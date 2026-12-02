-- =============================================================================
-- 20261202001000_third_party_management.sql  (v0.6.0 · gestión de terceros)
--
-- Amplía la tabla existente `third_parties` (no se duplica) y agrega:
--  · tipos de tercero configurables por empresa (proveedor, cliente, socio comercial,
--    intermediario, otro + los que cree la empresa);
--  · personas vinculadas (representantes legales, accionistas, beneficiarios finales);
--  · evaluaciones (registro inmutable) y planes de acción;
--  · detección de duplicados dentro de cada empresa (documento tributario normalizado,
--    nombre normalizado y similitud) y consulta de historial.
-- Todas las tablas llevan organization_id, claves compuestas (id, organization_id), RLS
-- con permisos módulo.acción, módulo activo (module_enabled) y auditoría.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- 1. Normalizadores (los usa la detección de duplicados) ------------------------------
create or replace function public.normalize_tax_id(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(upper(regexp_replace(coalesce(value, ''), '[^A-Za-z0-9]', '', 'g')), '');
$$;

-- Minúsculas, sin tildes ni puntos (S.A.C. = SAC), sin puntuación y sin sufijos societarios (S.A.C., SRL, LTDA…).
create or replace function public.normalize_name(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(
    regexp_replace(
      translate(replace(lower(coalesce(value, '')), '.', ''), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc'),
      '[^a-z0-9]+', ' ', 'g'),
    '(^| )(sac|sa|srl|sas|ltda|eirl|cia|inc|llc|ltd|cv|spa|sl|gmbh|corp|co)( |$)', ' ', 'g')), '');
$$;

-- 2. Tipos de tercero configurables ---------------------------------------------------
create table public.third_party_types (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  key              text not null check (key ~ '^[a-z0-9_]+$'),
  name             text not null check (char_length(btrim(name)) between 2 and 80),
  description      text check (char_length(description) <= 300),
  is_system        boolean not null default false,
  is_active        boolean not null default true,
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, key)
);
create unique index third_party_types_name_uq on public.third_party_types (organization_id, lower(btrim(name)));
create index third_party_types_created_by_idx on public.third_party_types (created_by);
create trigger third_party_types_set_updated_at
  before update on public.third_party_types
  for each row execute function public.set_updated_at();

create or replace function public.seed_third_party_types(org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.third_party_types (organization_id, key, name, is_system, created_by) values
    (org, 'supplier', 'Proveedor', true, null),
    (org, 'customer', 'Cliente', true, null),
    (org, 'business_partner', 'Socio comercial', true, null),
    (org, 'intermediary', 'Intermediario', true, null),
    (org, 'other', 'Otro', true, null)
  on conflict (organization_id, key) do nothing;
$$;

create or replace function public.bootstrap_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_settings (organization_id) values (new.id);

  insert into public.organization_modules (organization_id, module_key, enabled)
  select new.id, m.key, true from public.modules m where m.is_core;

  insert into public.roles (organization_id, key, name, description, permissions, is_system)
  select new.id, d.key, d.name, d.description, d.permissions, true
  from public.system_role_definitions() d;

  perform public.seed_third_party_types(new.id);
  return new;
end;
$$;

select public.seed_third_party_types(id) from public.organizations;

-- Los tipos de sistema no se eliminan ni cambian de clave; los personalizados sí se editan.
create or replace function public.guard_third_party_types()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or current_user not in ('authenticated', 'anon') then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    if new.is_system then
      raise exception 'No se pueden crear tipos de sistema' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.is_system and (tg_op = 'DELETE' or new.key is distinct from old.key
                        or new.is_system is distinct from old.is_system or new.name is distinct from old.name) then
    raise exception 'Los tipos de tercero de sistema solo pueden activarse o desactivarse' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.key is distinct from old.key or new.organization_id is distinct from old.organization_id) then
    raise exception 'No se puede cambiar la clave ni la empresa de un tipo' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger third_party_types_guard
  before insert or update or delete on public.third_party_types
  for each row execute function public.guard_third_party_types();

-- 3. Ampliación de third_parties -----------------------------------------------------------
create type public.person_type as enum ('natural', 'legal');

alter table public.third_parties
  add column person_type              public.person_type not null default 'legal',
  add column type_id                  uuid,
  add column tax_id_type              text check (tax_id_type is null or tax_id_type in ('RUC','NIT','RFC','CUIT','RUT','CIF','EIN','DNI','PASSPORT','OTHER')),
  add column trade_name               text check (char_length(trade_name) <= 200),
  add column economic_activity        text check (char_length(economic_activity) <= 300),
  add column address                  text check (char_length(address) <= 300),
  add column city                     text check (char_length(city) <= 120),
  add column contact_name             text check (char_length(contact_name) <= 200),
  add column contact_phone            text check (char_length(contact_phone) <= 40),
  add column business_unit_id         uuid,
  add column requesting_area_id       uuid,
  add column owner_membership_id      uuid,
  add column last_due_diligence_at    date,
  add column due_diligence_valid_until date,
  add column tax_id_normalized        text generated always as (public.normalize_tax_id(tax_id)) stored,
  add column name_normalized          text generated always as (public.normalize_name(name)) stored,
  add constraint third_parties_dd_dates check (
    due_diligence_valid_until is null or last_due_diligence_at is null
    or due_diligence_valid_until >= last_due_diligence_at),
  add constraint third_parties_type_fk foreign key (type_id, organization_id)
    references public.third_party_types (id, organization_id),
  add constraint third_parties_unit_fk foreign key (business_unit_id, organization_id)
    references public.business_units (id, organization_id) on delete set null (business_unit_id),
  add constraint third_parties_area_fk foreign key (requesting_area_id, organization_id)
    references public.areas (id, organization_id) on delete set null (requesting_area_id),
  add constraint third_parties_owner_fk foreign key (owner_membership_id, organization_id)
    references public.memberships (id, organization_id) on delete set null (owner_membership_id);

comment on column public.third_parties.category is 'En desuso desde v0.6.0: se reemplazó por type_id (tipos configurables). Se conserva para no perder datos.';

-- Terceros existentes y nuevos sin tipo explícito: «Otro».
update public.third_parties t set type_id = (
  select ty.id from public.third_party_types ty where ty.organization_id = t.organization_id and ty.key = 'other');
alter table public.third_parties alter column type_id set not null;

create or replace function public.third_parties_default_type()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.type_id is null then
    select ty.id into new.type_id from public.third_party_types ty
    where ty.organization_id = new.organization_id and ty.key = 'other';
  end if;
  return new;
end;
$$;
create trigger third_parties_default_type
  before insert on public.third_parties
  for each row execute function public.third_parties_default_type();

-- Duplicados exactos: mismo documento tributario normalizado y país dentro de la empresa.
alter table public.third_parties drop constraint third_parties_organization_id_tax_id_key;
create unique index third_parties_tax_id_uq
  on public.third_parties (organization_id, coalesce(country, ''), tax_id_normalized)
  where tax_id_normalized is not null;

create index third_parties_type_idx on public.third_parties (type_id, organization_id);
create index third_parties_unit_idx on public.third_parties (business_unit_id, organization_id);
create index third_parties_area_idx on public.third_parties (requesting_area_id, organization_id);
create index third_parties_owner_idx on public.third_parties (owner_membership_id, organization_id);
create index third_parties_status_idx on public.third_parties (organization_id, status, risk_level);
create index third_parties_name_trgm_idx on public.third_parties using gin (name_normalized extensions.gin_trgm_ops);

-- 4. Personas vinculadas ------------------------------------------------------------------
create type public.related_person_role as enum ('legal_representative', 'shareholder', 'beneficial_owner');

create table public.third_party_related_people (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id) on delete cascade,
  third_party_id        uuid not null,
  role                  public.related_person_role not null,
  person_type           public.person_type not null default 'natural',
  full_name             text not null check (char_length(btrim(full_name)) between 2 and 200),
  document_type         text check (char_length(document_type) <= 20),
  document_number       text check (char_length(document_number) <= 40),
  country               char(2) check (country ~ '^[A-Z]{2}$'),
  position              text check (char_length(position) <= 120),
  ownership_percentage  numeric(5, 2) check (ownership_percentage > 0 and ownership_percentage <= 100),
  is_pep                boolean not null default false,
  created_by            uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (third_party_id, organization_id)
    references public.third_parties (id, organization_id) on delete cascade,
  check (role = 'legal_representative' or ownership_percentage is not null)
);
create unique index third_party_related_people_doc_uq
  on public.third_party_related_people (third_party_id, role, lower(document_type), lower(document_number))
  where document_number is not null;
create index third_party_related_people_tp_idx on public.third_party_related_people (third_party_id, organization_id);
create index third_party_related_people_org_idx on public.third_party_related_people (organization_id);
create index third_party_related_people_created_by_idx on public.third_party_related_people (created_by);
create trigger third_party_related_people_set_updated_at
  before update on public.third_party_related_people
  for each row execute function public.set_updated_at();

-- La suma de participaciones accionarias de un tercero no puede superar 100 %.
create or replace function public.validate_shareholding()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  total numeric;
begin
  if new.role = 'shareholder' then
    select coalesce(sum(p.ownership_percentage), 0) into total
    from public.third_party_related_people p
    where p.third_party_id = new.third_party_id and p.organization_id = new.organization_id
      and p.role = 'shareholder' and p.id <> new.id;
    if total + new.ownership_percentage > 100 then
      raise exception 'La participación de los accionistas no puede superar el 100 %% (actual: %)', total
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger third_party_related_people_shareholding
  before insert or update of ownership_percentage, role on public.third_party_related_people
  for each row execute function public.validate_shareholding();

-- 5. Evaluaciones (registro inmutable) y planes de acción -------------------------------------
create table public.third_party_evaluations (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  third_party_id    uuid not null,
  evaluated_at      date not null default current_date,
  risk_level        public.risk_level not null,
  summary           text check (char_length(summary) <= 2000),
  valid_until       date not null,
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (third_party_id, organization_id)
    references public.third_parties (id, organization_id) on delete cascade,
  check (valid_until >= evaluated_at)
);
create index third_party_evaluations_tp_idx on public.third_party_evaluations (third_party_id, organization_id, evaluated_at desc);
create index third_party_evaluations_org_idx on public.third_party_evaluations (organization_id);
create index third_party_evaluations_created_by_idx on public.third_party_evaluations (created_by);

-- Una evaluación más reciente actualiza el riesgo y la vigencia de la debida diligencia del tercero.
create or replace function public.apply_evaluation_to_third_party()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.third_parties t
     set risk_level = new.risk_level,
         last_due_diligence_at = new.evaluated_at,
         due_diligence_valid_until = new.valid_until
   where t.id = new.third_party_id and t.organization_id = new.organization_id
     and (t.last_due_diligence_at is null or t.last_due_diligence_at <= new.evaluated_at);
  return new;
end;
$$;
create trigger third_party_evaluations_apply
  after insert on public.third_party_evaluations
  for each row execute function public.apply_evaluation_to_third_party();

-- Inmutables para la aplicación: sin UPDATE ni DELETE (el borrado en cascada del tercero sigue funcionando).
create or replace function public.prevent_evaluation_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    raise exception 'Las evaluaciones no se modifican ni se eliminan: registre una nueva' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger third_party_evaluations_immutable
  before update or delete on public.third_party_evaluations
  for each row execute function public.prevent_evaluation_change();

create type public.action_plan_status as enum ('open', 'in_progress', 'completed', 'cancelled');

create table public.third_party_action_plans (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id) on delete cascade,
  third_party_id        uuid not null,
  evaluation_id         uuid,
  title                 text not null check (char_length(btrim(title)) between 3 and 200),
  description           text check (char_length(description) <= 2000),
  owner_membership_id   uuid,
  due_date              date,
  status                public.action_plan_status not null default 'open',
  completed_at          timestamptz,
  created_by            uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (third_party_id, organization_id)
    references public.third_parties (id, organization_id) on delete cascade,
  foreign key (evaluation_id, organization_id)
    references public.third_party_evaluations (id, organization_id) on delete set null (evaluation_id),
  foreign key (owner_membership_id, organization_id)
    references public.memberships (id, organization_id) on delete set null (owner_membership_id)
);
create index third_party_action_plans_tp_idx on public.third_party_action_plans (third_party_id, organization_id, status);
create index third_party_action_plans_eval_idx on public.third_party_action_plans (evaluation_id, organization_id);
create index third_party_action_plans_owner_idx on public.third_party_action_plans (owner_membership_id, organization_id);
create index third_party_action_plans_org_idx on public.third_party_action_plans (organization_id);
create index third_party_action_plans_created_by_idx on public.third_party_action_plans (created_by);
create trigger third_party_action_plans_set_updated_at
  before update on public.third_party_action_plans
  for each row execute function public.set_updated_at();

create or replace function public.set_action_plan_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then
    new.completed_at := now();
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;
create trigger third_party_action_plans_completion
  before insert or update of status on public.third_party_action_plans
  for each row execute function public.set_action_plan_completion();

-- 6. Documentos: tipo documental -------------------------------------------------------------
alter table public.documents add column doc_type text check (char_length(doc_type) <= 60);

-- 7. Flujo: el riesgo y la vigencia de la debida diligencia dependen de evaluar ------------------
create or replace function public.guard_third_party_workflow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.risk_level is not null
       or new.last_due_diligence_at is not null or new.due_diligence_valid_until is not null then
      raise exception 'Un tercero nuevo se registra como borrador, sin riesgo ni debida diligencia' using errcode = '42501';
    end if;
    return new;
  end if;
  if (new.risk_level is distinct from old.risk_level
      or new.last_due_diligence_at is distinct from old.last_due_diligence_at
      or new.due_diligence_valid_until is distinct from old.due_diligence_valid_until)
     and not public.has_org_permission(new.organization_id, 'third_parties.evaluate') then
    raise exception 'Asignar riesgo o vigencia de la debida diligencia requiere el permiso de evaluar' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if new.status in ('approved', 'rejected') or old.status in ('approved', 'rejected') then
      if not public.has_org_permission(new.organization_id, 'third_parties.approve') then
        raise exception 'Aprobar, rechazar o reabrir un tercero requiere el permiso de aprobar' using errcode = '42501';
      end if;
    elsif new.status = 'in_review' and not (
        public.has_org_permission(new.organization_id, 'third_parties.evaluate')
        or public.has_org_permission(new.organization_id, 'third_parties.edit')) then
      raise exception 'Enviar a revisión requiere el permiso de evaluar o editar' using errcode = '42501';
    end if;
  end if;
  -- Las columnas generadas aún no están calculadas en NEW dentro de un trigger BEFORE.
  if (to_jsonb(new) - 'status' - 'risk_level' - 'updated_at' - 'last_due_diligence_at' - 'due_diligence_valid_until'
        - 'tax_id_normalized' - 'name_normalized')
     is distinct from
     (to_jsonb(old) - 'status' - 'risk_level' - 'updated_at' - 'last_due_diligence_at' - 'due_diligence_valid_until'
        - 'tax_id_normalized' - 'name_normalized')
     and not public.has_org_permission(new.organization_id, 'third_parties.edit') then
    raise exception 'Editar los datos del tercero requiere el permiso de editar' using errcode = '42501';
  end if;
  if new.organization_id is distinct from old.organization_id then
    raise exception 'No se puede mover un tercero a otra empresa' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- 8. RLS ---------------------------------------------------------------------------------------
alter table public.third_party_types          enable row level security;
alter table public.third_party_related_people enable row level security;
alter table public.third_party_evaluations    enable row level security;
alter table public.third_party_action_plans   enable row level security;

create policy third_party_types_select on public.third_party_types
  for select to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.view'));
create policy third_party_types_insert on public.third_party_types
  for insert to authenticated
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.admin'));
create policy third_party_types_update on public.third_party_types
  for update to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.admin'))
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.admin'));
create policy third_party_types_delete on public.third_party_types
  for delete to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.admin'));

create policy related_people_select on public.third_party_related_people
  for select to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.view'));
create policy related_people_insert on public.third_party_related_people
  for insert to authenticated
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.edit'));
create policy related_people_update on public.third_party_related_people
  for update to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.edit'))
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.edit'));
create policy related_people_delete on public.third_party_related_people
  for delete to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.edit'));

create policy evaluations_select on public.third_party_evaluations
  for select to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.view'));
create policy evaluations_insert on public.third_party_evaluations
  for insert to authenticated
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.evaluate'));

create policy action_plans_select on public.third_party_action_plans
  for select to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.view'));
create policy action_plans_insert on public.third_party_action_plans
  for insert to authenticated
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.evaluate'));
create policy action_plans_update on public.third_party_action_plans
  for update to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.evaluate'))
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.evaluate'));
create policy action_plans_delete on public.third_party_action_plans
  for delete to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.delete'));

create trigger audit_third_party_types
  after insert or update or delete on public.third_party_types
  for each row execute function public.audit_row_change();
create trigger audit_third_party_related_people
  after insert or update or delete on public.third_party_related_people
  for each row execute function public.audit_row_change();
create trigger audit_third_party_evaluations
  after insert on public.third_party_evaluations
  for each row execute function public.audit_row_change();
create trigger audit_third_party_action_plans
  after insert or update or delete on public.third_party_action_plans
  for each row execute function public.audit_row_change();

-- 9. Duplicados e historial --------------------------------------------------------------------
-- Candidatos a duplicado DENTRO de la empresa (SECURITY INVOKER: RLS limita el resultado).
create or replace function public.find_third_party_duplicates(
  p_org uuid, p_name text, p_tax_id text, p_country text default null, p_exclude uuid default null)
returns table (id uuid, name text, tax_id text, country text, status public.third_party_status,
               match_kind text, similarity real)
language sql
stable
set search_path = ''
as $$
  with q as (
    select public.normalize_tax_id(p_tax_id) as tax, public.normalize_name(p_name) as nm
  ), scored as (
    select t.id, t.name, t.tax_id, t.country::text as country, t.status,
      case
        when q.tax is not null and t.tax_id_normalized = q.tax
             and (p_country is null or t.country is null or t.country = p_country) then 'tax_id'
        when q.nm is not null and t.name_normalized = q.nm then 'name'
        else 'similar'
      end as match_kind,
      case when q.nm is null or t.name_normalized is null then 0
           else extensions.similarity(t.name_normalized, q.nm) end as sim
    from public.third_parties t, q
    where t.organization_id = p_org and (p_exclude is null or t.id <> p_exclude)
  )
  select s.id, s.name, s.tax_id, s.country, s.status, s.match_kind, s.sim
  from scored s
  where s.match_kind in ('tax_id', 'name') or s.sim >= 0.7
  order by (s.match_kind = 'tax_id') desc, s.sim desc
  limit 10;
$$;

-- Historial del tercero: sus cambios y los de sus personas, evaluaciones, planes y documentos.
-- Lo lee quien puede ver terceros (no exige audit.view) y solo de su empresa.
create or replace function public.third_party_history(p_third_party uuid)
returns table (id bigint, created_at timestamptz, actor text, action text, entity_type text, entity_id text, changes jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.created_at, coalesce(p.full_name, p.email::text, 'Sistema'), l.action, l.entity_type,
         l.entity_id, l.metadata -> 'changes'
  from public.third_parties t
  join public.audit_logs l on l.organization_id = t.organization_id
  left join public.profiles p on p.id = l.actor_id
  where t.id = p_third_party
    and public.module_enabled(t.organization_id, 'third_party_dd')
    and public.has_org_permission(t.organization_id, 'third_parties.view')
    and (
      (l.entity_type = 'third_parties' and l.entity_id = t.id::text)
      or (l.entity_type in ('third_party_related_people', 'third_party_evaluations', 'third_party_action_plans', 'documents')
          and (l.metadata -> 'changes' ->> 'third_party_id' = t.id::text
               or l.entity_id in (
                 select r.id::text from public.third_party_related_people r where r.third_party_id = t.id
                 union all select e.id::text from public.third_party_evaluations e where e.third_party_id = t.id
                 union all select a.id::text from public.third_party_action_plans a where a.third_party_id = t.id
                 union all select d.id::text from public.documents d where d.third_party_id = t.id)))
    )
  order by l.created_at desc, l.id desc
  limit 200;
$$;

-- Permisos de ejecución (misma política que 0007).
revoke execute on function
  public.seed_third_party_types(uuid), public.guard_third_party_types(), public.third_parties_default_type(),
  public.validate_shareholding(), public.apply_evaluation_to_third_party(), public.prevent_evaluation_change(),
  public.set_action_plan_completion()
  from public, anon, authenticated;
revoke execute on function
  public.find_third_party_duplicates(uuid, text, text, text, uuid), public.third_party_history(uuid),
  public.normalize_tax_id(text), public.normalize_name(text)
  from public, anon;
grant execute on function
  public.find_third_party_duplicates(uuid, text, text, text, uuid), public.third_party_history(uuid),
  public.normalize_tax_id(text), public.normalize_name(text)
  to authenticated;

-- Catálogo de módulos: la gestión de terceros sube la versión del módulo.
update public.modules set version = '0.2.0',
  description = 'Gestión de terceros (registro, personas vinculadas, evaluaciones, documentos, importación) y debida diligencia.'
 where key = 'third_party_dd';
