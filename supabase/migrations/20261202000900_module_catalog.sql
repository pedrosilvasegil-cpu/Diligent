-- =============================================================================
-- 20261202000900_module_catalog.sql  (v0.5.0 · administración de módulos)
--
--  1. Catálogo de módulos: icono, ruta, versión, disponibilidad, dependencias
--     y permisos asociados.
--  2. Reglas de activación por empresa en la base de datos: solo módulos
--     "disponibles", con sus dependencias activas; no se desactiva un módulo del
--     que otro activo depende; el núcleo no se desactiva.
--  3. Control de acceso en base de datos: los datos de un módulo desactivado
--     (o retirado) no son accesibles, pero NO se eliminan.
--  4. Auditoría específica de activación y desactivación.
-- =============================================================================

create type public.module_availability as enum ('available', 'in_development', 'disabled');

alter table public.modules
  add column icon          text    not null default 'layers' check (icon ~ '^[a-z][a-z0-9-]*$'),
  add column route         text    check (route is null or route ~ '^[a-z0-9-]+$'),
  add column version       text    not null default '0.1.0' check (version ~ '^\d+\.\d+\.\d+$'),
  add column availability  public.module_availability not null default 'in_development',
  add column dependencies  text[]  not null default '{}',
  add column permissions   text[]  not null default '{}';

comment on column public.modules.availability is
  'available = implementado y activable; in_development = aún no implementado (no activable en producción); disabled = retirado de la plataforma.';
comment on column public.modules.route is 'Segmento de ruta bajo /empresa/<slug>/ (null = sin pantalla propia).';
comment on column public.modules.permissions is 'Permisos (módulo.acción) que gobiernan el módulo.';

-- Catálogo vigente. Mantener sincronizado con src/modules/registry.ts (hay una prueba que lo compara).
update public.modules set
  icon = 'building', route = null, version = '1.0.0', availability = 'available', dependencies = '{}',
  permissions = array['organization.view','organization.edit','org_structure.view','org_structure.create','org_structure.edit',
                      'org_structure.delete','members.view','members.create','members.edit','members.admin',
                      'roles.view','roles.create','roles.edit','roles.delete','audit.view','audit.export']
 where key = 'core';
update public.modules set
  icon = 'handshake', route = 'terceros', version = '0.1.0', availability = 'available', dependencies = array['core'],
  permissions = array['third_parties.view','third_parties.create','third_parties.edit','third_parties.delete',
                      'third_parties.evaluate','third_parties.approve','third_parties.export','third_parties.admin',
                      'documents.view','documents.create','documents.delete','documents.export']
 where key = 'third_party_dd';

insert into public.modules (key, name, description, is_core, sort_order, icon, route, version, availability, dependencies, permissions) values
  ('questionnaires', 'Cuestionarios de debida diligencia', 'Plantillas, versiones y respuesta de cuestionarios por tercero.',
    false, 20, 'clipboard', 'cuestionarios', '0.0.0', 'in_development', array['third_party_dd'], '{}'),
  ('reports', 'Reportes y tableros', 'Indicadores y reportes del programa de cumplimiento.',
    false, 30, 'chart', 'reportes', '0.0.0', 'in_development', array['third_party_dd'], '{}');

alter table public.modules
  add constraint modules_core_available check (not is_core or availability = 'available'),
  add constraint modules_no_self_dependency check (not (key = any (dependencies)));

-- Dependencias y permisos deben existir en el catálogo.
create or replace function public.validate_module_definition()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  bad text;
begin
  select d into bad from unnest(new.dependencies) d
  where not exists (select 1 from public.modules m where m.key = d) and d <> new.key limit 1;
  if bad is not null then
    raise exception 'El módulo % depende de un módulo inexistente: %', new.key, bad using errcode = 'P0001';
  end if;
  select p into bad from unnest(new.permissions) p
  where not exists (select 1 from public.permissions c where c.key = p) limit 1;
  if bad is not null then
    raise exception 'El módulo % referencia un permiso inexistente: %', new.key, bad using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger modules_validate_definition
  before insert or update on public.modules
  for each row execute function public.validate_module_definition();
-- Validar también las filas ya cargadas.
update public.modules set sort_order = sort_order;

-- Ajustes de plataforma. Sin políticas: solo las funciones SECURITY DEFINER la leen.
create table public.platform_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
alter table public.platform_settings enable row level security;
revoke all on public.platform_settings from anon, authenticated;
insert into public.platform_settings (key, value) values ('allow_in_development_modules', 'false'::jsonb);
comment on table public.platform_settings is
  'Ajustes globales. allow_in_development_modules debe ser false en producción; solo entornos de desarrollo lo ponen en true (por SQL).';

-- ¿Puede usarse el módulo en la plataforma? (disponible, o en desarrollo si el entorno lo permite)
create or replace function public.module_is_usable(p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select m.availability = 'available'
        or (m.availability = 'in_development' and coalesce((
              select (s.value)::text = 'true' from public.platform_settings s
              where s.key = 'allow_in_development_modules'), false))
    from public.modules m where m.key = p_module
  ), false);
$$;

-- ¿Está el módulo activo para la empresa y es utilizable? El núcleo siempre lo está.
create or replace function public.module_enabled(org_id uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.module_is_usable(p_module) and (
    exists (select 1 from public.modules m where m.key = p_module and m.is_core)
    or exists (
      select 1 from public.organization_modules om
      where om.organization_id = org_id and om.module_key = p_module and om.enabled
    )
  );
$$;

-- Módulos efectivamente activos de la empresa (los que la interfaz y el servidor pueden usar).
create or replace function public.org_enabled_modules(org_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.key order by m.sort_order), '{}')
  from public.modules m
  where (public.is_org_member(org_id) or public.is_platform_admin())
    and public.module_enabled(org_id, m.key);
$$;

-- 2. Reglas de activación -----------------------------------------------------------------
create or replace function public.guard_org_module_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.modules;
  missing text;
  dependent text;
  turning_on boolean := tg_op in ('INSERT', 'UPDATE') and new.enabled and (tg_op = 'INSERT' or not old.enabled);
  turning_off boolean := (tg_op = 'DELETE' and old.enabled)
                         or (tg_op = 'UPDATE' and old.enabled and not new.enabled);
  org uuid := coalesce(new.organization_id, old.organization_id);
  mkey text := coalesce(new.module_key, old.module_key);
begin
  -- Baja de la empresa (borrado en cascada): no se aplican las reglas de activación.
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = org) then
    return old;
  end if;

  select * into m from public.modules where modules.key = mkey;

  if turning_on then
    if not public.module_is_usable(mkey) then
      raise exception 'El módulo «%» está %: no puede activarse', m.name,
        case m.availability when 'in_development' then 'en desarrollo' else 'deshabilitado en la plataforma' end
        using errcode = 'P0001';
    end if;
    select d into missing from unnest(m.dependencies) d
    where not exists (select 1 from public.organization_modules om
                      where om.organization_id = org and om.module_key = d and om.enabled)
      and not exists (select 1 from public.modules c where c.key = d and c.is_core)
    limit 1;
    if missing is not null then
      raise exception 'El módulo «%» requiere activar antes: %', m.name,
        (select name from public.modules where modules.key = missing) using errcode = 'P0001';
    end if;
  end if;

  if turning_off then
    if m.is_core then
      raise exception 'El módulo «%» es parte del núcleo y no puede desactivarse', m.name using errcode = 'P0001';
    end if;
    select d.name into dependent
    from public.modules d
    join public.organization_modules om on om.module_key = d.key and om.organization_id = org and om.enabled
    where mkey = any (d.dependencies)
    limit 1;
    if dependent is not null then
      raise exception 'No puede desactivar «%»: el módulo «%» depende de él', m.name, dependent using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

alter table public.organization_modules
  add column updated_by uuid references public.profiles (id) on delete set null;
create index organization_modules_updated_by_idx on public.organization_modules (updated_by);

create trigger organization_modules_guard
  before insert or update or delete on public.organization_modules
  for each row execute function public.guard_org_module_change();

-- 4. Auditoría de activación ---------------------------------------------------------------
drop trigger audit_organization_modules on public.organization_modules;

create or replace function public.audit_module_activation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := coalesce(new.organization_id, old.organization_id);
  mkey text := coalesce(new.module_key, old.module_key);
  was boolean := case when tg_op = 'INSERT' then false else old.enabled end;
  now_on boolean := case when tg_op = 'DELETE' then false else new.enabled end;
begin
  -- Baja de la empresa (cascada): no hay a quién atribuir el evento.
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = org) then
    return old;
  end if;
  if was is distinct from now_on or tg_op = 'INSERT' then
    insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, metadata)
    values (org, (select auth.uid()),
            case when now_on then 'modules.activated' else 'modules.deactivated' end,
            'organization_modules', mkey,
            jsonb_build_object('module', mkey, 'enabled', now_on, 'previous', was,
                               'version', (select version from public.modules where modules.key = mkey),
                               'organization_id', org));
  end if;
  return coalesce(new, old);
end;
$$;
create trigger audit_organization_modules
  after insert or update or delete on public.organization_modules
  for each row execute function public.audit_module_activation();

-- Cambios en el catálogo (versión, disponibilidad) también se auditan (sin empresa).
create trigger audit_modules
  after update on public.modules
  for each row execute function public.audit_row_change('key');

-- 3. Control de acceso en base de datos ------------------------------------------------------
-- Los datos de debida diligencia solo son accesibles con el módulo activo. Desactivarlo no borra nada.
drop policy third_parties_select on public.third_parties;
create policy third_parties_select on public.third_parties
  for select to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and (public.has_org_permission(organization_id, 'third_parties.view')
              or public.is_third_party_user(id)));
drop policy third_parties_insert on public.third_parties;
create policy third_parties_insert on public.third_parties
  for insert to authenticated
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.create'));
drop policy third_parties_update on public.third_parties;
create policy third_parties_update on public.third_parties
  for update to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and (public.has_org_permission(organization_id, 'third_parties.edit')
              or public.has_org_permission(organization_id, 'third_parties.evaluate')
              or public.has_org_permission(organization_id, 'third_parties.approve')))
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and (public.has_org_permission(organization_id, 'third_parties.edit')
                   or public.has_org_permission(organization_id, 'third_parties.evaluate')
                   or public.has_org_permission(organization_id, 'third_parties.approve')));
drop policy third_parties_delete on public.third_parties;
create policy third_parties_delete on public.third_parties
  for delete to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.delete'));

drop policy third_party_users_select on public.third_party_users;
create policy third_party_users_select on public.third_party_users
  for select to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and (user_id = (select auth.uid())
              or public.has_org_permission(organization_id, 'third_parties.view')));
drop policy third_party_users_write on public.third_party_users;
create policy third_party_users_write on public.third_party_users
  for all to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'third_parties.admin'))
  with check (public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.admin'));

drop policy documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and (public.has_org_permission(organization_id, 'documents.view')
              or (third_party_id is not null and public.is_third_party_user(third_party_id))));
drop policy documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    public.module_enabled(organization_id, 'third_party_dd')
    and uploaded_by = (select auth.uid())
    and (public.has_org_permission(organization_id, 'documents.create')
         or (third_party_id is not null and public.is_third_party_user(third_party_id)))
  );
drop policy documents_delete on public.documents;
create policy documents_delete on public.documents
  for delete to authenticated
  using (public.module_enabled(organization_id, 'third_party_dd')
         and public.has_org_permission(organization_id, 'documents.delete'));

-- Storage de documentos: misma regla (la ruta lleva la empresa).
create or replace function public.can_access_document_path(object_name text, write_access boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with parts as (
    select public.try_uuid(split_part(object_name, '/', 1)) as org_id,
           split_part(object_name, '/', 2) as scope
  )
  select coalesce((
    select case
      when p.org_id is null then false
      when not public.module_enabled(p.org_id, 'third_party_dd') then false
      when public.has_org_permission(p.org_id,
             case when write_access then 'documents.create' else 'documents.view' end) then true
      when p.scope <> 'org' and public.try_uuid(p.scope) is not null then public.access_ok() and exists (
        select 1 from public.third_party_users u
        join public.organizations o on o.id = u.organization_id
        where u.third_party_id = public.try_uuid(p.scope)
          and u.organization_id = p.org_id
          and u.user_id = (select auth.uid())
          and o.status = 'active'
      )
      else false
    end
    from parts p
  ), false);
$$;

drop policy documents_bucket_delete on storage.objects;
create policy documents_bucket_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents'
         and public.module_enabled(public.try_uuid(split_part(name, '/', 1)), 'third_party_dd')
         and public.has_org_permission(public.try_uuid(split_part(name, '/', 1)), 'documents.delete'));

-- Permisos de ejecución (misma política que la migración 0007).
revoke execute on function
  public.validate_module_definition(), public.guard_org_module_change(), public.audit_module_activation()
  from public, anon, authenticated;
revoke execute on function
  public.module_is_usable(text), public.module_enabled(uuid, text), public.org_enabled_modules(uuid)
  from public, anon;
grant execute on function
  public.module_is_usable(text), public.module_enabled(uuid, text), public.org_enabled_modules(uuid)
  to authenticated;

-- ¿El entorno permite activar módulos en desarrollo? (solo para que el panel de superadministrador lo explique)
create or replace function public.modules_allow_in_development()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_platform_admin() and coalesce((
    select (s.value)::text = 'true' from public.platform_settings s where s.key = 'allow_in_development_modules'), false);
$$;
revoke execute on function public.modules_allow_in_development() from public, anon;
grant execute on function public.modules_allow_in_development() to authenticated;
