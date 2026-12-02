-- =============================================================================
-- Módulo de superadministrador (v0.3.0)
--
--  1. Límites de usuarios y almacenamiento por organización (con su control).
--  2. Administrador principal y trazabilidad de la suspensión.
--  3. Confidencialidad: el superadministrador YA NO accede por defecto a los
--     datos de negocio de los clientes (terceros, documentos, auditoría interna).
--  4. Funciones de métricas agregadas (solo conteos) para el panel.
-- =============================================================================

-- 1 y 2. Columnas ---------------------------------------------------------------
alter table public.organizations
  add column max_users          integer check (max_users is null or max_users between 1 and 100000),
  add column max_storage_mb     integer check (max_storage_mb is null or max_storage_mb between 1 and 10000000),
  add column primary_admin_id   uuid references public.profiles (id) on delete set null,
  add column suspended_at       timestamptz,
  add column suspension_reason  text check (char_length(suspension_reason) <= 500);

comment on column public.organizations.max_users is 'Máximo de usuarios (invitados + activos). NULL = sin límite.';
comment on column public.organizations.max_storage_mb is 'Almacenamiento máximo en MB. NULL = sin límite.';
comment on column public.organizations.primary_admin_id is 'Administrador principal: miembro con rol owner o admin.';

-- Guarda: solo el superadministrador cambia estado, slug, límites y administrador
-- principal; el administrador principal debe ser miembro con rol owner/admin; la
-- suspensión se registra (fecha y motivo).
create or replace function public.guard_organization_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_platform_admin() then
    if new.status is distinct from old.status
       or new.slug is distinct from old.slug
       or new.max_users is distinct from old.max_users
       or new.max_storage_mb is distinct from old.max_storage_mb
       or new.primary_admin_id is distinct from old.primary_admin_id
       or new.suspended_at is distinct from old.suspended_at
       or new.suspension_reason is distinct from old.suspension_reason then
      raise exception 'Solo un superadministrador puede cambiar el estado, el identificador, los límites o el administrador principal'
        using errcode = '42501';
    end if;
  end if;

  if new.primary_admin_id is not null and new.primary_admin_id is distinct from old.primary_admin_id then
    if not exists (
      select 1 from public.memberships m
      join public.roles r on r.id = m.role_id
      where m.organization_id = new.id
        and m.user_id = new.primary_admin_id
        and m.status in ('invited', 'active')
        and r.key in ('owner', 'admin')
    ) then
      raise exception 'El administrador principal debe ser un usuario de la organización con rol Propietario o Administrador'
        using errcode = 'P0001';
    end if;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'suspended' then
      new.suspended_at := now();
    else
      new.suspended_at := null;
      new.suspension_reason := null;
    end if;
  elsif new.status = 'active' then
    new.suspension_reason := null;
  end if;
  return new;
end;
$$;

-- Si el administrador principal deja de pertenecer a la organización, se libera el cargo.
create or replace function public.release_primary_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or new.status = 'disabled' or new.role_id is distinct from old.role_id then
    update public.organizations o set primary_admin_id = null
    where o.id = old.organization_id
      and o.primary_admin_id = old.user_id
      and (tg_op = 'DELETE' or new.status = 'disabled'
           or not exists (select 1 from public.roles r where r.id = new.role_id and r.key in ('owner','admin')));
  end if;
  return coalesce(new, old);
end;
$$;

create trigger memberships_release_primary_admin
  after update or delete on public.memberships
  for each row execute function public.release_primary_admin();

-- Límites: se aplican en la base de datos, no solo en la interfaz ------------------
create or replace function public.enforce_user_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_allowed integer;
  current_count integer;
begin
  if tg_op = 'UPDATE' and not (old.status = 'disabled' and new.status <> 'disabled') then
    return new;
  end if;
  select max_users into max_allowed from public.organizations where id = new.organization_id;
  if max_allowed is null or new.status = 'disabled' then
    return new;
  end if;
  select count(*) into current_count from public.memberships
  where organization_id = new.organization_id and status <> 'disabled'
    and (tg_op = 'INSERT' or id <> new.id);
  if current_count >= max_allowed then
    raise exception 'Se alcanzó el límite de usuarios de la organización (%).', max_allowed
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger memberships_enforce_user_limit
  before insert or update on public.memberships
  for each row execute function public.enforce_user_limit();

create or replace function public.enforce_storage_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_mb integer;
  used bigint;
begin
  select max_storage_mb into max_mb from public.organizations where id = new.organization_id;
  if max_mb is null then
    return new;
  end if;
  select coalesce(sum(size_bytes), 0) into used from public.documents
  where organization_id = new.organization_id;
  if used + new.size_bytes > max_mb::bigint * 1048576 then
    raise exception 'Se alcanzó el límite de almacenamiento de la organización (% MB).', max_mb
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger documents_enforce_storage_limit
  before insert on public.documents
  for each row execute function public.enforce_storage_limit();

-- 3. Confidencialidad -----------------------------------------------------------
-- Permisos que el superadministrador ejerce sobre cualquier organización: solo los
-- de administración de la cuenta. Nunca terceros, documentos ni auditoría interna.
create or replace function public.platform_admin_permissions()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['organization.read', 'organization.manage', 'members.read', 'members.manage'];
$$;

create or replace function public.has_org_permission(org_id uuid, permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (public.is_platform_admin() and permission = any (public.platform_admin_permissions()))
    or (
      public.access_ok() and public.org_mfa_ok(org_id) and exists (
        select 1
        from public.memberships m
        join public.roles r on r.id = m.role_id
        join public.organizations o on o.id = m.organization_id
        where m.organization_id = org_id
          and m.user_id = (select auth.uid())
          and m.status = 'active'
          and o.status = 'active'
          and permission = any (r.permissions)
      )
    );
$$;

create or replace function public.my_org_permissions(org_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.is_platform_admin() then public.platform_admin_permissions()
    when not (public.access_ok() and public.org_mfa_ok(org_id)) then '{}'::text[]
    else coalesce((
      select r.permissions
      from public.memberships m
      join public.roles r on r.id = m.role_id
      join public.organizations o on o.id = m.organization_id
      where m.organization_id = org_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
        and o.status = 'active'
    ), '{}')
  end;
$$;

-- El superadministrador solo ve eventos de administración (no los de terceros ni documentos).
create or replace function public.platform_visible_entity(entity text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select entity in ('organizations', 'organization_settings', 'organization_modules',
                    'memberships', 'roles', 'profiles', 'platform_admins');
$$;

drop policy audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    (public.is_platform_admin() and public.platform_visible_entity(entity_type))
    or (organization_id is not null and public.has_org_permission(organization_id, 'audit.read'))
  );

-- 4. Métricas agregadas (solo conteos; sin contenido de clientes) ----------------
create or replace function public.platform_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Acceso restringido a superadministradores' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'organizations',          (select count(*) from public.organizations),
    'active_organizations',   (select count(*) from public.organizations where status = 'active'),
    'suspended_organizations',(select count(*) from public.organizations where status = 'suspended'),
    'users',                  (select count(*) from public.profiles),
    'active_users',           (select count(*) from public.profiles where status = 'active'),
    'enabled_modules',        (select count(*) from public.organization_modules om
                               join public.modules m on m.key = om.module_key
                               where om.enabled and not m.is_core),
    'modules', coalesce((
      select jsonb_agg(jsonb_build_object('key', m.key, 'name', m.name, 'organizations', c.n)
                       order by m.sort_order)
      from public.modules m
      cross join lateral (select count(*) n from public.organization_modules om
                          where om.module_key = m.key and om.enabled) c
      where not m.is_core), '[]'::jsonb),
    'documents',              (select count(*) from public.documents),
    'storage_bytes',          (select coalesce(sum(size_bytes), 0) from public.documents)
  );
end;
$$;

create or replace function public.platform_org_metrics()
returns table (
  organization_id uuid,
  members_total bigint,
  members_active bigint,
  third_parties bigint,
  documents bigint,
  storage_bytes bigint,
  enabled_modules bigint,
  last_activity_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Acceso restringido a superadministradores' using errcode = '42501';
  end if;
  return query
  select o.id,
         (select count(*) from public.memberships m where m.organization_id = o.id and m.status <> 'disabled'),
         (select count(*) from public.memberships m where m.organization_id = o.id and m.status = 'active'),
         (select count(*) from public.third_parties t where t.organization_id = o.id),
         (select count(*) from public.documents d where d.organization_id = o.id),
         (select coalesce(sum(d.size_bytes), 0)::bigint from public.documents d where d.organization_id = o.id),
         (select count(*) from public.organization_modules om join public.modules mo on mo.key = om.module_key
            where om.organization_id = o.id and om.enabled and not mo.is_core),
         (select max(a.created_at) from public.audit_logs a where a.organization_id = o.id)
  from public.organizations o;
end;
$$;

revoke all on function public.platform_dashboard() from public, anon;
revoke all on function public.platform_org_metrics() from public, anon;
grant execute on function public.platform_dashboard() to authenticated;
grant execute on function public.platform_org_metrics() to authenticated;
