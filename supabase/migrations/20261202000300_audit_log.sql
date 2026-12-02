-- =============================================================================
-- 20261202000300_audit_log.sql
-- Registro de auditoría inmutable: cambios de datos (triggers) y eventos de
-- aplicación (función log_audit_event).
-- =============================================================================

create table public.audit_logs (
  id               bigint generated always as identity primary key,
  organization_id  uuid references public.organizations (id) on delete set null,
  actor_id         uuid references public.profiles (id) on delete set null,
  action           text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  entity_type      text not null,
  entity_id        text,
  metadata         jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);

comment on table public.audit_logs is 'Bitácora inmutable de auditoría. Sin UPDATE ni DELETE desde la aplicación.';

create index audit_logs_org_created_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id);

alter table public.audit_logs enable row level security;

create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    public.is_platform_admin()
    or (organization_id is not null and public.has_org_permission(organization_id, 'audit.read'))
  );
-- Sin políticas INSERT/UPDATE/DELETE: solo se escribe mediante funciones
-- SECURITY DEFINER, y nadie (salvo service role) puede alterar registros.

-- Inmutabilidad reforzada incluso para roles con BYPASSRLS distintos de postgres.
create or replace function public.prevent_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Única excepción: la FK "on delete set null" al eliminar una organización.
  -- El identificador original se conserva en metadata.organization_id.
  if tg_op = 'UPDATE'
     and old.organization_id is not null and new.organization_id is null
     and (to_jsonb(new) - 'organization_id') = (to_jsonb(old) - 'organization_id')
     and not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return new;
  end if;
  raise exception 'El registro de auditoría es inmutable' using errcode = '42501';
end;
$$;

create trigger audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_mutation();

-- -----------------------------------------------------------------------------
-- Eventos de aplicación (inicio de sesión, invitaciones, exportaciones...).
-- -----------------------------------------------------------------------------
create or replace function public.log_audit_event(
  p_organization_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;
  if p_organization_id is not null
     and not public.is_platform_admin()
     and not public.is_org_member(p_organization_id)
     and not exists (select 1 from public.memberships m
                     where m.organization_id = p_organization_id and m.user_id = (select auth.uid())) then
    raise exception 'Sin acceso a la organización' using errcode = '42501';
  end if;

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_organization_id, (select auth.uid()), p_action, p_entity_type, p_entity_id,
          coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('organization_id', p_organization_id))
  returning id into new_id;
  return new_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Auditoría automática de cambios en tablas de negocio.
-- Guarda las columnas modificadas (UPDATE) o la fila completa (INSERT/DELETE).
-- -----------------------------------------------------------------------------
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  row_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  org_id uuid;
  changes jsonb;
begin
  org_id := coalesce(
    (coalesce(row_new, row_old) ->> 'organization_id')::uuid,
    case when tg_table_name = 'organizations' then (coalesce(row_new, row_old) ->> 'id')::uuid end
  );

  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('old', row_old -> n.key, 'new', n.value)), '{}'::jsonb)
      into changes
      from jsonb_each(row_new) n
     where n.key <> 'updated_at' and (row_old -> n.key) is distinct from n.value;
    if changes = '{}'::jsonb then
      return new;
    end if;
  else
    changes := coalesce(row_new, row_old);
  end if;

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
  values (
    -- Si la organización ya no existe (borrado en cascada) el registro se conserva
    -- sin FK; el identificador original queda en metadata.organization_id.
    case when exists (select 1 from public.organizations o where o.id = org_id) then org_id end,
    (select auth.uid()),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    coalesce(row_new, row_old) ->> coalesce(nullif(tg_argv[0], ''), 'id'),
    jsonb_build_object('changes', changes, 'organization_id', org_id)
  );

  return coalesce(new, old);
end;
$$;

create trigger audit_organizations
  after insert or update or delete on public.organizations
  for each row execute function public.audit_row_change();
create trigger audit_organization_settings
  after update on public.organization_settings
  for each row execute function public.audit_row_change('organization_id');
create trigger audit_organization_modules
  after insert or update or delete on public.organization_modules
  for each row execute function public.audit_row_change('module_key');
create trigger audit_roles
  after insert or update or delete on public.roles
  for each row execute function public.audit_row_change();
create trigger audit_memberships
  after insert or update or delete on public.memberships
  for each row execute function public.audit_row_change();
