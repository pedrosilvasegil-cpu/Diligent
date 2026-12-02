-- =============================================================================
-- 20261202000800_enterprise_portal_rbac.sql  (v0.4.0 · portal empresarial)
--
--  1. RBAC granular: catálogo "módulo.acción" (ver, crear, editar, eliminar,
--     evaluar, aprobar, exportar, administrar) que reemplaza a read/manage.
--  2. Roles de sistema (6 iniciales + propietario) definidos en una sola función.
--  3. Anti-escalada: un rol personalizado nunca contiene permisos de plataforma ni
--     más permisos de los que tiene quien lo crea; nadie asigna roles superiores.
--  4. Estructura organizacional: unidades de negocio, áreas/departamentos y
--     asociación de usuarios a unidades.
--  5. Datos de la empresa (tipo de documento tributario, logo) y preferencias.
--  6. Flujo de terceros: evaluar y aprobar exigen su propio permiso.
-- =============================================================================

-- 1. Catálogo de permisos ---------------------------------------------------------
alter table public.permissions
  add column module      text,
  add column action      text,
  add column assignable  boolean not null default true,
  add column sort_order  integer not null default 100;

comment on column public.permissions.assignable is
  'false = permiso de plataforma: ningún rol de empresa (ni de sistema ni personalizado) puede contenerlo.';

insert into public.permissions (key, description, module, action, assignable, sort_order) values
  ('organization.view',     'Ver los datos de la empresa',                                'organization',  'view',     true,  10),
  ('organization.edit',     'Editar datos, logo y configuración de la empresa',           'organization',  'edit',     true,  11),
  ('org_structure.view',    'Ver unidades de negocio, áreas y departamentos',             'org_structure', 'view',     true,  20),
  ('org_structure.create',  'Crear unidades de negocio, áreas y departamentos',           'org_structure', 'create',   true,  21),
  ('org_structure.edit',    'Editar unidades de negocio, áreas y departamentos',          'org_structure', 'edit',     true,  22),
  ('org_structure.delete',  'Eliminar unidades de negocio, áreas y departamentos',        'org_structure', 'delete',   true,  23),
  ('members.view',          'Ver usuarios de la empresa y su actividad',                  'members',       'view',     true,  30),
  ('members.create',        'Invitar usuarios',                                           'members',       'create',   true,  31),
  ('members.edit',          'Editar usuarios y asociarlos a unidades de negocio',         'members',       'edit',     true,  32),
  ('members.admin',         'Cambiar roles y activar o desactivar cuentas',               'members',       'admin',    true,  37),
  ('roles.view',            'Ver roles y su matriz de permisos',                          'roles',         'view',     true,  40),
  ('roles.create',          'Crear roles personalizados',                                 'roles',         'create',   true,  41),
  ('roles.edit',            'Modificar los permisos de roles personalizados',             'roles',         'edit',     true,  42),
  ('roles.delete',          'Eliminar roles personalizados',                              'roles',         'delete',   true,  43),
  ('audit.view',            'Consultar el registro de auditoría y la actividad',          'audit',         'view',     true,  50),
  ('audit.export',          'Exportar el registro de auditoría',                          'audit',         'export',   true,  56),
  ('third_parties.view',    'Ver terceros',                                               'third_parties', 'view',     true,  60),
  ('third_parties.create',  'Registrar terceros',                                         'third_parties', 'create',   true,  61),
  ('third_parties.edit',    'Editar terceros',                                            'third_parties', 'edit',     true,  62),
  ('third_parties.delete',  'Eliminar terceros',                                          'third_parties', 'delete',   true,  63),
  ('third_parties.evaluate','Evaluar terceros y asignar su nivel de riesgo',              'third_parties', 'evaluate', true,  64),
  ('third_parties.approve', 'Aprobar o rechazar terceros',                                'third_parties', 'approve',  true,  65),
  ('third_parties.export',  'Exportar el listado de terceros',                            'third_parties', 'export',   true,  66),
  ('third_parties.admin',   'Administrar la configuración del módulo de terceros',        'third_parties', 'admin',    true,  67),
  ('documents.view',        'Ver y descargar documentos',                                 'documents',     'view',     true,  70),
  ('documents.create',      'Subir documentos',                                           'documents',     'create',   true,  71),
  ('documents.delete',      'Eliminar documentos',                                        'documents',     'delete',   true,  73),
  ('documents.export',      'Exportar documentos',                                        'documents',     'export',   true,  76),
  ('platform.admin',        'Administrar la plataforma (solo superadministradores)',      'platform',      'admin',    false, 900);

-- Equivalencias de los permisos anteriores (para roles personalizados ya existentes).
create temporary table _perm_map (old_key text, new_key text);
insert into _perm_map values
  ('organization.read', 'organization.view'), ('organization.read', 'org_structure.view'),
  ('organization.manage', 'organization.edit'), ('organization.manage', 'org_structure.create'),
  ('organization.manage', 'org_structure.edit'), ('organization.manage', 'org_structure.delete'),
  ('members.read', 'members.view'), ('members.read', 'roles.view'),
  ('members.manage', 'members.create'), ('members.manage', 'members.edit'), ('members.manage', 'members.admin'),
  ('roles.manage', 'roles.create'), ('roles.manage', 'roles.edit'), ('roles.manage', 'roles.delete'),
  ('audit.read', 'audit.view'),
  ('third_parties.read', 'third_parties.view'),
  ('third_parties.manage', 'third_parties.create'), ('third_parties.manage', 'third_parties.edit'),
  ('third_parties.manage', 'third_parties.delete'),
  ('documents.read', 'documents.view'),
  ('documents.manage', 'documents.create'), ('documents.manage', 'documents.delete');

-- Los roles personalizados conservan lo que ya podían hacer (los de sistema se rehacen abajo).
update public.roles r
   set permissions = coalesce((
         select array_agg(distinct m.new_key order by m.new_key)
         from unnest(r.permissions) p join _perm_map m on m.old_key = p
       ), '{}')
 where not r.is_system;

-- Sin los permisos anteriores el catálogo queda solo con módulo.acción.
drop table _perm_map;
update public.roles set permissions = '{}' where is_system;  -- se recalcula en el paso 2
delete from public.permissions where module is null;

alter table public.permissions
  alter column module set not null,
  alter column action set not null,
  add constraint permissions_action_check
    check (action in ('view', 'create', 'edit', 'delete', 'evaluate', 'approve', 'export', 'admin')),
  add constraint permissions_key_matches check (key = module || '.' || action),
  add constraint permissions_module_action_unique unique (module, action);

-- 2. Roles de sistema -------------------------------------------------------------
-- Única definición de los roles iniciales: la usan el alta de empresas y la
-- actualización de las empresas existentes.
create or replace function public.system_role_definitions()
returns table (key text, name text, description text, permissions text[])
language sql
stable
set search_path = ''
as $$
  select * from (values
    ('owner', 'Propietario', 'Control total de la empresa. Único rol que puede otorgar o retirar el rol Propietario.',
      (select array_agg(p.key order by p.sort_order) from public.permissions p where p.assignable)),
    ('admin', 'Administrador empresarial', 'Administra la configuración, la estructura, los usuarios y los roles de la empresa.',
      (select array_agg(p.key order by p.sort_order) from public.permissions p where p.assignable)),
    ('compliance_officer', 'Oficial de cumplimiento', 'Dirige el programa: evalúa, aprueba, exporta y supervisa la auditoría.',
      array['organization.view', 'org_structure.view', 'members.view', 'roles.view', 'audit.view', 'audit.export',
            'third_parties.view', 'third_parties.create', 'third_parties.edit', 'third_parties.evaluate',
            'third_parties.approve', 'third_parties.export', 'third_parties.admin',
            'documents.view', 'documents.create', 'documents.delete', 'documents.export']),
    ('analyst', 'Analista de cumplimiento', 'Opera la debida diligencia: registra, edita y evalúa terceros.',
      array['organization.view', 'org_structure.view', 'third_parties.view', 'third_parties.create',
            'third_parties.edit', 'third_parties.evaluate', 'third_parties.export',
            'documents.view', 'documents.create', 'documents.export']),
    ('approver', 'Aprobador', 'Aprueba o rechaza terceros evaluados.',
      array['organization.view', 'org_structure.view', 'third_parties.view', 'third_parties.approve',
            'documents.view']),
    ('requester', 'Solicitante', 'Registra solicitudes de terceros y adjunta documentos.',
      array['organization.view', 'org_structure.view', 'third_parties.view', 'third_parties.create',
            'documents.view', 'documents.create']),
    ('viewer', 'Auditor / consulta', 'Solo lectura y exportación, incluida la auditoría.',
      array['organization.view', 'org_structure.view', 'members.view', 'roles.view', 'audit.view',
            'audit.export', 'third_parties.view', 'third_parties.export', 'documents.view',
            'documents.export'])
  ) as t(key, name, description, permissions);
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

  return new;
end;
$$;

-- Empresas existentes: actualizar roles de sistema y crear los que faltan.
insert into public.roles (organization_id, key, name, description, permissions, is_system)
select o.id, d.key, d.name, d.description, d.permissions, true
from public.organizations o
cross join public.system_role_definitions() d
on conflict (organization_id, key) do update
  set name = excluded.name, description = excluded.description, permissions = excluded.permissions;

-- 3. Guardas anti-escalada --------------------------------------------------------

-- Los permisos deben existir y ser asignables (nunca de plataforma). Quien crea o
-- modifica un rol solo puede otorgar permisos que él mismo posee.
create or replace function public.validate_role_permissions()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  bad text;
  actor uuid := (select auth.uid());
begin
  select p into bad
  from unnest(new.permissions) as p
  where not exists (select 1 from public.permissions c where c.key = p)
  limit 1;
  if bad is not null then
    raise exception 'Permiso desconocido: %', bad using errcode = '22023';
  end if;

  select p into bad
  from unnest(new.permissions) as p
  join public.permissions c on c.key = p
  where not c.assignable
  limit 1;
  if bad is not null then
    raise exception 'El permiso % es de plataforma y no puede asignarse a un rol de empresa', bad
      using errcode = '42501';
  end if;

  -- Los roles de sistema los crea el alta de la empresa; solo los personalizados se limitan.
  if actor is not null and not new.is_system then
    select p into bad
    from unnest(new.permissions) as p
    where (tg_op = 'INSERT' or not (p = any (old.permissions)))
      and not public.has_org_permission(new.organization_id, p)
    limit 1;
    if bad is not null then
      raise exception 'No puede otorgar el permiso %: usted no lo posee', bad using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Roles de sistema inmutables; un rol personalizado solo lo edita o elimina quien
-- posee todos sus permisos (evita degradar o borrar roles superiores al propio).
create or replace function public.guard_system_roles()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  missing text;
begin
  if (select auth.uid()) is null or public.is_platform_admin() then
    return coalesce(new, old);
  end if;
  if old.is_system then
    raise exception 'Los roles de sistema no se pueden modificar' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.is_system or new.organization_id is distinct from old.organization_id
                           or new.key is distinct from old.key) then
    raise exception 'No se puede cambiar la clave, la organización ni el tipo de un rol' using errcode = '42501';
  end if;
  select p into missing from unnest(old.permissions) p
  where not public.has_org_permission(old.organization_id, p) limit 1;
  if missing is not null then
    raise exception 'No puede modificar un rol con permisos que usted no posee (%)', missing
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

-- Membresías: crear, cambiar rol o estado exige permisos propios; el rol asignado
-- no puede superar los permisos de quien lo asigna; el rol Propietario es exclusivo.
create or replace function public.guard_membership_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  org uuid := coalesce(new.organization_id, old.organization_id);
  owner_role uuid;
  excess text;
begin
  if actor is null or public.is_platform_admin() then
    return coalesce(new, old);
  end if;

  select id into owner_role from public.roles where organization_id = org and key = 'owner';

  -- Única transición permitida sobre la propia membresía: aceptar la invitación
  -- (la ejecuta accept_pending_invitations; RLS impide hacerlo por UPDATE directo).
  if tg_op = 'UPDATE' and old.user_id = actor
     and old.status = 'invited' and new.status = 'active'
     and new.role_id = old.role_id and new.organization_id = old.organization_id then
    return new;
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old.user_id = actor then
    raise exception 'No puede modificar su propia membresía' using errcode = '42501';
  end if;

  if (tg_op in ('INSERT', 'UPDATE') and new.role_id = owner_role)
     or (tg_op in ('UPDATE', 'DELETE') and old.role_id = owner_role) then
    if not public.has_org_role(org, 'owner') then
      raise exception 'Solo un propietario puede gestionar el rol Propietario' using errcode = '42501';
    end if;
  end if;

  -- Cambiar rol o estado de una cuenta existente es una acción administrativa.
  if tg_op = 'UPDATE'
     and (new.role_id is distinct from old.role_id or new.status is distinct from old.status)
     and not public.has_org_permission(org, 'members.admin') then
    raise exception 'Cambiar el rol o el estado requiere el permiso de administrar usuarios'
      using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and (new.user_id is distinct from old.user_id
                           or new.organization_id is distinct from old.organization_id) then
    raise exception 'No se puede cambiar el usuario ni la organización de una membresía' using errcode = '42501';
  end if;

  -- El rol asignado no puede contener permisos que quien asigna no tenga.
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.role_id is distinct from old.role_id) then
    select p into excess
    from public.roles r, unnest(r.permissions) p
    where r.id = new.role_id and not public.has_org_permission(org, p)
    limit 1;
    if excess is not null then
      raise exception 'No puede asignar un rol con permisos que usted no posee (%)', excess
        using errcode = '42501';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

-- Permisos del superadministrador sobre cualquier empresa: solo administración de la cuenta.
create or replace function public.platform_admin_permissions()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['organization.view', 'organization.edit',
               'members.view', 'members.create', 'members.edit', 'members.admin'];
$$;

-- 4. Políticas RLS con los permisos nuevos -----------------------------------------
drop policy organizations_update on public.organizations;
create policy organizations_update on public.organizations
  for update to authenticated
  using (public.has_org_permission(id, 'organization.edit'))
  with check (public.has_org_permission(id, 'organization.edit'));

drop policy organization_settings_update on public.organization_settings;
create policy organization_settings_update on public.organization_settings
  for update to authenticated
  using (public.has_org_permission(organization_id, 'organization.edit'))
  with check (public.has_org_permission(organization_id, 'organization.edit'));

-- Roles: se leen con roles.view (o siendo miembro, para mostrar el rol propio).
drop policy roles_select on public.roles;
create policy roles_select on public.roles
  for select to authenticated
  using (public.is_platform_admin() or public.is_org_member(organization_id));
drop policy roles_insert on public.roles;
create policy roles_insert on public.roles
  for insert to authenticated
  with check (public.has_org_permission(organization_id, 'roles.create'));
drop policy roles_update on public.roles;
create policy roles_update on public.roles
  for update to authenticated
  using (public.has_org_permission(organization_id, 'roles.edit'))
  with check (public.has_org_permission(organization_id, 'roles.edit'));
drop policy roles_delete on public.roles;
create policy roles_delete on public.roles
  for delete to authenticated
  using (public.has_org_permission(organization_id, 'roles.delete'));

drop policy memberships_select on public.memberships;
create policy memberships_select on public.memberships
  for select to authenticated
  using (user_id = (select auth.uid())
         or public.has_org_permission(organization_id, 'members.view'));
drop policy memberships_insert on public.memberships;
create policy memberships_insert on public.memberships
  for insert to authenticated
  with check (public.has_org_permission(organization_id, 'members.create'));
drop policy memberships_update on public.memberships;
create policy memberships_update on public.memberships
  for update to authenticated
  using (public.has_org_permission(organization_id, 'members.edit')
         or public.has_org_permission(organization_id, 'members.admin'))
  with check (public.has_org_permission(organization_id, 'members.edit')
              or public.has_org_permission(organization_id, 'members.admin'));
drop policy memberships_delete on public.memberships;
create policy memberships_delete on public.memberships
  for delete to authenticated
  using (public.has_org_permission(organization_id, 'members.admin'));

drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or public.is_platform_admin()
    or exists (
      select 1 from public.memberships m
      where m.user_id = profiles.id
        and public.has_org_permission(m.organization_id, 'members.view')
    )
  );

drop policy audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    (public.is_platform_admin() and public.platform_visible_entity(entity_type))
    or (organization_id is not null and public.has_org_permission(organization_id, 'audit.view'))
  );

drop policy third_parties_select on public.third_parties;
create policy third_parties_select on public.third_parties
  for select to authenticated
  using (public.has_org_permission(organization_id, 'third_parties.view')
         or public.is_third_party_user(id));
drop policy third_parties_insert on public.third_parties;
create policy third_parties_insert on public.third_parties
  for insert to authenticated
  with check (public.has_org_permission(organization_id, 'third_parties.create'));
drop policy third_parties_update on public.third_parties;
create policy third_parties_update on public.third_parties
  for update to authenticated
  using (public.has_org_permission(organization_id, 'third_parties.edit')
         or public.has_org_permission(organization_id, 'third_parties.evaluate')
         or public.has_org_permission(organization_id, 'third_parties.approve'))
  with check (public.has_org_permission(organization_id, 'third_parties.edit')
              or public.has_org_permission(organization_id, 'third_parties.evaluate')
              or public.has_org_permission(organization_id, 'third_parties.approve'));
drop policy third_parties_delete on public.third_parties;
create policy third_parties_delete on public.third_parties
  for delete to authenticated
  using (public.has_org_permission(organization_id, 'third_parties.delete'));

drop policy third_party_users_select on public.third_party_users;
create policy third_party_users_select on public.third_party_users
  for select to authenticated
  using (user_id = (select auth.uid())
         or public.has_org_permission(organization_id, 'third_parties.view'));
drop policy third_party_users_write on public.third_party_users;
create policy third_party_users_write on public.third_party_users
  for all to authenticated
  using (public.has_org_permission(organization_id, 'third_parties.admin'))
  with check (public.has_org_permission(organization_id, 'third_parties.admin'));

drop policy documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated
  using (public.has_org_permission(organization_id, 'documents.view')
         or (third_party_id is not null and public.is_third_party_user(third_party_id)));
drop policy documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (public.has_org_permission(organization_id, 'documents.create')
         or (third_party_id is not null and public.is_third_party_user(third_party_id)))
  );
drop policy documents_delete on public.documents;
create policy documents_delete on public.documents
  for delete to authenticated
  using (public.has_org_permission(organization_id, 'documents.delete'));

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
         and public.has_org_permission(public.try_uuid(split_part(name, '/', 1)), 'documents.delete'));

-- 5. Estructura organizacional ------------------------------------------------------
create table public.business_units (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 2 and 120),
  code             text check (code ~ '^[A-Za-z0-9._-]{1,20}$'),
  description      text check (char_length(description) <= 500),
  is_active        boolean not null default true,
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id)
);
create unique index business_units_name_uq on public.business_units (organization_id, lower(btrim(name)));
create unique index business_units_code_uq on public.business_units (organization_id, lower(code)) where code is not null;
create index business_units_created_by_idx on public.business_units (created_by);
create trigger business_units_set_updated_at
  before update on public.business_units
  for each row execute function public.set_updated_at();

create type public.area_kind as enum ('area', 'department');

create table public.areas (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  kind              public.area_kind not null default 'area',
  name              text not null check (char_length(btrim(name)) between 2 and 120),
  code              text check (code ~ '^[A-Za-z0-9._-]{1,20}$'),
  description       text check (char_length(description) <= 500),
  business_unit_id  uuid,
  parent_id         uuid,
  is_active         boolean not null default true,
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, organization_id),
  -- Las referencias compuestas impiden vincular con una unidad o área de otra empresa.
  foreign key (business_unit_id, organization_id)
    references public.business_units (id, organization_id) on delete set null (business_unit_id),
  foreign key (parent_id, organization_id)
    references public.areas (id, organization_id) on delete set null (parent_id),
  check (parent_id is null or parent_id <> id)
);
create unique index areas_name_uq on public.areas (organization_id, kind, lower(btrim(name)));
create unique index areas_code_uq on public.areas (organization_id, lower(code)) where code is not null;
create index areas_unit_idx on public.areas (business_unit_id, organization_id);
create index areas_parent_idx on public.areas (parent_id, organization_id);
create index areas_created_by_idx on public.areas (created_by);
create trigger areas_set_updated_at
  before update on public.areas
  for each row execute function public.set_updated_at();

-- Un departamento puede colgar de un área; un área no tiene padre (una sola jerarquía).
create or replace function public.validate_area_hierarchy()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is not null then
    if new.kind = 'area' then
      raise exception 'Un área no puede depender de otra área' using errcode = '23514';
    end if;
    if not exists (select 1 from public.areas p
                   where p.id = new.parent_id and p.organization_id = new.organization_id and p.kind = 'area') then
      raise exception 'Un departamento solo puede pertenecer a un área' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger areas_validate_hierarchy
  before insert or update of kind, parent_id on public.areas
  for each row execute function public.validate_area_hierarchy();

-- Un área que ya tiene departamentos no puede convertirse en departamento.
create or replace function public.guard_area_kind_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind = 'department' and old.kind = 'area'
     and exists (select 1 from public.areas c where c.parent_id = new.id and c.organization_id = new.organization_id) then
    raise exception 'El área tiene departamentos: muévalos antes de cambiar su tipo' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger areas_guard_kind
  before update of kind on public.areas
  for each row execute function public.guard_area_kind_change();

-- Usuarios <-> unidades de negocio (de la misma empresa por construcción).
alter table public.memberships add constraint memberships_id_org_unique unique (id, organization_id);

create table public.membership_business_units (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  membership_id     uuid not null,
  business_unit_id  uuid not null,
  created_by        uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  unique (membership_id, business_unit_id),
  foreign key (membership_id, organization_id)
    references public.memberships (id, organization_id) on delete cascade,
  foreign key (business_unit_id, organization_id)
    references public.business_units (id, organization_id) on delete cascade
);
create index membership_business_units_unit_idx on public.membership_business_units (business_unit_id, organization_id);
create index membership_business_units_org_idx on public.membership_business_units (organization_id);
create index membership_business_units_created_by_idx on public.membership_business_units (created_by);

alter table public.business_units            enable row level security;
alter table public.areas                     enable row level security;
alter table public.membership_business_units enable row level security;

create policy business_units_select on public.business_units
  for select to authenticated using (public.has_org_permission(organization_id, 'org_structure.view'));
create policy business_units_insert on public.business_units
  for insert to authenticated with check (public.has_org_permission(organization_id, 'org_structure.create'));
create policy business_units_update on public.business_units
  for update to authenticated
  using (public.has_org_permission(organization_id, 'org_structure.edit'))
  with check (public.has_org_permission(organization_id, 'org_structure.edit'));
create policy business_units_delete on public.business_units
  for delete to authenticated using (public.has_org_permission(organization_id, 'org_structure.delete'));

create policy areas_select on public.areas
  for select to authenticated using (public.has_org_permission(organization_id, 'org_structure.view'));
create policy areas_insert on public.areas
  for insert to authenticated with check (public.has_org_permission(organization_id, 'org_structure.create'));
create policy areas_update on public.areas
  for update to authenticated
  using (public.has_org_permission(organization_id, 'org_structure.edit'))
  with check (public.has_org_permission(organization_id, 'org_structure.edit'));
create policy areas_delete on public.areas
  for delete to authenticated using (public.has_org_permission(organization_id, 'org_structure.delete'));

create policy membership_business_units_select on public.membership_business_units
  for select to authenticated
  using (public.has_org_permission(organization_id, 'members.view')
         or exists (select 1 from public.memberships m
                    where m.id = membership_id and m.user_id = (select auth.uid())
                      and public.is_org_member(m.organization_id)));
create policy membership_business_units_insert on public.membership_business_units
  for insert to authenticated with check (public.has_org_permission(organization_id, 'members.edit'));
create policy membership_business_units_delete on public.membership_business_units
  for delete to authenticated using (public.has_org_permission(organization_id, 'members.edit'));

create trigger audit_business_units
  after insert or update or delete on public.business_units
  for each row execute function public.audit_row_change();
create trigger audit_areas
  after insert or update or delete on public.areas
  for each row execute function public.audit_row_change();
create trigger audit_membership_business_units
  after insert or delete on public.membership_business_units
  for each row execute function public.audit_row_change();

-- 6. Datos de la empresa y preferencias ---------------------------------------------
alter table public.organizations
  add column tax_id_type text check (tax_id_type is null or tax_id_type in ('RUC', 'NIT', 'RFC', 'CUIT', 'RUT', 'CIF', 'EIN', 'OTHER')),
  add column logo_path   text check (logo_path is null or (char_length(logo_path) <= 300
                                       and split_part(logo_path, '/', 1) = id::text));

comment on column public.organizations.logo_path is 'Ruta en el bucket privado org-logos: {organization_id}/{archivo}.';

alter table public.organization_settings
  add column date_format text not null default 'dd/MM/yyyy' check (date_format in ('dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd')),
  add column currency    text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  add column fiscal_year_start_month integer not null default 1 check (fiscal_year_start_month between 1 and 12);

create or replace function public.validate_org_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.timezone) then
    raise exception 'Zona horaria no válida: %', new.timezone using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger organization_settings_validate_timezone
  before insert or update of timezone on public.organization_settings
  for each row execute function public.validate_org_timezone();

-- Logos: bucket privado; se leen con URL firmada generada por el servidor.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-logos', 'org-logos', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy org_logos_select on storage.objects
  for select to authenticated
  using (bucket_id = 'org-logos'
         and (public.is_platform_admin() or public.is_org_member(public.try_uuid(split_part(name, '/', 1)))));
create policy org_logos_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'org-logos'
              and public.has_org_permission(public.try_uuid(split_part(name, '/', 1)), 'organization.edit'));
create policy org_logos_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'org-logos'
         and public.has_org_permission(public.try_uuid(split_part(name, '/', 1)), 'organization.edit'));

-- 7. Flujo de terceros: evaluar y aprobar tienen permiso propio -----------------------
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
    if new.status <> 'draft' or new.risk_level is not null then
      raise exception 'Un tercero nuevo se registra como borrador y sin nivel de riesgo' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.risk_level is distinct from old.risk_level
     and not public.has_org_permission(new.organization_id, 'third_parties.evaluate') then
    raise exception 'Asignar el nivel de riesgo requiere el permiso de evaluar' using errcode = '42501';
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
  -- Aprobar o evaluar no autoriza a editar los datos del tercero.
  if (to_jsonb(new) - 'status' - 'risk_level' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'risk_level' - 'updated_at')
     and not public.has_org_permission(new.organization_id, 'third_parties.edit') then
    raise exception 'Editar los datos del tercero requiere el permiso de editar' using errcode = '42501';
  end if;
  if new.organization_id is distinct from old.organization_id then
    raise exception 'No se puede mover un tercero a otra empresa' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger third_parties_guard_workflow
  before insert or update on public.third_parties
  for each row execute function public.guard_third_party_workflow();

-- 8. Permisos de ejecución (misma política que la migración 0007) ---------------------
revoke execute on function
  public.system_role_definitions(), public.guard_third_party_workflow(),
  public.validate_area_hierarchy(), public.guard_area_kind_change(), public.validate_org_timezone(),
  public.validate_role_permissions(), public.guard_system_roles()
  from public, anon, authenticated;
