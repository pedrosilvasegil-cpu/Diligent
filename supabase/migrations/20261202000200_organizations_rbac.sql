-- =============================================================================
-- 20261202000200_organizations_rbac.sql
-- Multiempresa: organizaciones, configuración, catálogo de módulos,
-- roles por organización (RBAC), membresías y funciones de autorización.
-- =============================================================================

create type public.organization_status as enum ('active', 'suspended');
create type public.membership_status as enum ('invited', 'active', 'disabled');

-- -----------------------------------------------------------------------------
-- Catálogo global de permisos (claves estables usadas por roles y por el código).
-- Mantener sincronizado con src/lib/auth/permissions.ts.
-- -----------------------------------------------------------------------------
create table public.permissions (
  key          text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  description  text not null
);

insert into public.permissions (key, description) values
  ('organization.read',     'Ver los datos de la organización'),
  ('organization.manage',   'Editar datos y configuración de la organización'),
  ('members.read',          'Ver usuarios de la organización'),
  ('members.manage',        'Invitar, modificar y desactivar usuarios'),
  ('roles.manage',          'Crear y editar roles personalizados'),
  ('audit.read',            'Consultar el registro de auditoría'),
  ('third_parties.read',    'Ver terceros'),
  ('third_parties.manage',  'Crear y editar terceros'),
  ('documents.read',        'Ver documentos'),
  ('documents.manage',      'Subir y eliminar documentos');

-- -----------------------------------------------------------------------------
-- Organizaciones (empresas clientes = inquilinos).
-- -----------------------------------------------------------------------------
create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 160),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 60),
  legal_name  text check (char_length(legal_name) <= 200),
  tax_id      text check (char_length(tax_id) <= 40),
  country     char(2) check (country ~ '^[A-Z]{2}$'),
  status      public.organization_status not null default 'active',
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.organizations is 'Empresas clientes. Cada fila es un inquilino aislado.';

create trigger organizations_set_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

create table public.organization_settings (
  organization_id  uuid primary key references public.organizations (id) on delete cascade,
  locale           text not null default 'es',
  timezone         text not null default 'America/Bogota',
  primary_color    text check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  settings         jsonb not null default '{}'::jsonb,
  updated_at       timestamptz not null default now()
);

create trigger organization_settings_set_updated_at
  before update on public.organization_settings
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Catálogo de módulos de negocio y su activación por organización.
-- -----------------------------------------------------------------------------
create table public.modules (
  key          text primary key check (key ~ '^[a-z_]+$'),
  name         text not null,
  description  text not null,
  is_core      boolean not null default false,
  sort_order   int not null default 100
);

insert into public.modules (key, name, description, is_core, sort_order) values
  ('core',             'Núcleo',                         'Usuarios, roles, configuración y auditoría.', true, 0),
  ('third_party_dd',   'Debida diligencia de terceros',  'Registro, evaluación y monitoreo de terceros.', false, 10);

create table public.organization_modules (
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  module_key       text not null references public.modules (key) on delete restrict,
  enabled          boolean not null default true,
  config           jsonb not null default '{}'::jsonb,
  updated_at       timestamptz not null default now(),
  primary key (organization_id, module_key)
);

create trigger organization_modules_set_updated_at
  before update on public.organization_modules
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Roles por organización. Los roles de sistema se crean al crear la empresa.
-- -----------------------------------------------------------------------------
create table public.roles (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  key              text not null check (key ~ '^[a-z_]+$'),
  name             text not null check (char_length(name) between 2 and 80),
  description      text,
  permissions      text[] not null default '{}',
  is_system        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, key),
  unique (id, organization_id)  -- permite FK compuestas que impiden mezclar empresas
);

create trigger roles_set_updated_at
  before update on public.roles
  for each row execute function public.set_updated_at();

-- Valida que todos los permisos existan en el catálogo.
create or replace function public.validate_role_permissions()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  unknown text;
begin
  select p into unknown
  from unnest(new.permissions) as p
  where not exists (select 1 from public.permissions c where c.key = p)
  limit 1;
  if unknown is not null then
    raise exception 'Permiso desconocido: %', unknown using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger roles_validate_permissions
  before insert or update of permissions on public.roles
  for each row execute function public.validate_role_permissions();

-- -----------------------------------------------------------------------------
-- Membresías: usuario <-> organización con un rol de esa misma organización.
-- -----------------------------------------------------------------------------
create table public.memberships (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  role_id          uuid not null,
  status           public.membership_status not null default 'active',
  invited_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, user_id),
  foreign key (role_id, organization_id) references public.roles (id, organization_id)
);

create index memberships_user_idx on public.memberships (user_id);

create trigger memberships_set_updated_at
  before update on public.memberships
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Funciones de autorización (SECURITY DEFINER para evitar recursión en RLS).
-- -----------------------------------------------------------------------------
create or replace function public.is_org_member(org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and o.status = 'active'
  );
$$;

create or replace function public.has_org_permission(org_id uuid, permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_platform_admin() or exists (
    select 1
    from public.memberships m
    join public.roles r on r.id = m.role_id
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and o.status = 'active'
      and permission = any (r.permissions)
  );
$$;

create or replace function public.has_org_role(org_id uuid, role_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    join public.roles r on r.id = m.role_id
    where m.organization_id = org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and r.key = role_key
  );
$$;

-- Permisos efectivos del usuario actual en una organización (para la UI).
create or replace function public.my_org_permissions(org_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.is_platform_admin() then (select array_agg(key order by key) from public.permissions)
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

-- -----------------------------------------------------------------------------
-- Alta de organización: crea configuración, módulos core y roles de sistema.
-- -----------------------------------------------------------------------------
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

  insert into public.roles (organization_id, key, name, description, permissions, is_system) values
    (new.id, 'owner', 'Propietario', 'Control total de la organización.',
      (select array_agg(key order by key) from public.permissions), true),
    (new.id, 'admin', 'Administrador', 'Administra usuarios, configuración y módulos.',
      (select array_agg(key order by key) from public.permissions), true),
    (new.id, 'compliance_officer', 'Oficial de cumplimiento', 'Gestiona terceros, documentos y consulta auditoría.',
      array['organization.read','members.read','audit.read','third_parties.read','third_parties.manage','documents.read','documents.manage'], true),
    (new.id, 'analyst', 'Analista', 'Opera la debida diligencia de terceros.',
      array['organization.read','third_parties.read','third_parties.manage','documents.read','documents.manage'], true),
    (new.id, 'viewer', 'Consulta', 'Acceso de solo lectura.',
      array['organization.read','third_parties.read','documents.read'], true);

  return new;
end;
$$;

create trigger organizations_bootstrap
  after insert on public.organizations
  for each row execute function public.bootstrap_organization();

-- -----------------------------------------------------------------------------
-- Guardas de integridad que RLS no puede expresar por columna.
-- -----------------------------------------------------------------------------

-- Solo el superadministrador cambia estado o slug de una organización.
create or replace function public.guard_organization_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_platform_admin() then
    if new.status is distinct from old.status or new.slug is distinct from old.slug then
      raise exception 'Solo un superadministrador puede cambiar el estado o el identificador de la organización'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger organizations_guard_update
  before update on public.organizations
  for each row execute function public.guard_organization_update();

-- Los roles de sistema no se pueden modificar ni eliminar desde la aplicación.
create or replace function public.guard_system_roles()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or public.is_platform_admin() then
    return coalesce(new, old);
  end if;
  if old.is_system then
    raise exception 'Los roles de sistema no se pueden modificar' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.is_system then
    raise exception 'No se pueden crear roles de sistema' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger roles_guard_system
  before update or delete on public.roles
  for each row execute function public.guard_system_roles();

create or replace function public.guard_role_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_platform_admin() and new.is_system then
    raise exception 'No se pueden crear roles de sistema' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger roles_guard_insert
  before insert on public.roles
  for each row execute function public.guard_role_insert();

-- Solo un propietario (o superadministrador) puede otorgar o retirar el rol owner,
-- y nadie puede modificar su propia membresía.
create or replace function public.guard_membership_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  owner_role uuid;
begin
  if actor is null or public.is_platform_admin() then
    return coalesce(new, old);
  end if;

  select id into owner_role from public.roles
  where organization_id = coalesce(new.organization_id, old.organization_id) and key = 'owner';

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
    if not public.has_org_role(coalesce(new.organization_id, old.organization_id), 'owner') then
      raise exception 'Solo un propietario puede gestionar el rol Propietario' using errcode = '42501';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger memberships_guard_change
  before insert or update or delete on public.memberships
  for each row execute function public.guard_membership_change();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.permissions          enable row level security;
alter table public.organizations        enable row level security;
alter table public.organization_settings enable row level security;
alter table public.modules              enable row level security;
alter table public.organization_modules enable row level security;
alter table public.roles                enable row level security;
alter table public.memberships          enable row level security;

-- Catálogos: lectura para cualquier usuario autenticado.
create policy permissions_select on public.permissions
  for select to authenticated using (true);
create policy modules_select on public.modules
  for select to authenticated using (true);

-- Organizaciones
create policy organizations_select on public.organizations
  for select to authenticated
  using (public.is_platform_admin() or public.is_org_member(id));
create policy organizations_insert on public.organizations
  for insert to authenticated
  with check (public.is_platform_admin());
create policy organizations_update on public.organizations
  for update to authenticated
  using (public.has_org_permission(id, 'organization.manage'))
  with check (public.has_org_permission(id, 'organization.manage'));
create policy organizations_delete on public.organizations
  for delete to authenticated
  using (public.is_platform_admin());

-- Configuración
create policy organization_settings_select on public.organization_settings
  for select to authenticated
  using (public.is_platform_admin() or public.is_org_member(organization_id));
create policy organization_settings_update on public.organization_settings
  for update to authenticated
  using (public.has_org_permission(organization_id, 'organization.manage'))
  with check (public.has_org_permission(organization_id, 'organization.manage'));

-- Módulos contratados: los ve la empresa, los gestiona el superadministrador.
create policy organization_modules_select on public.organization_modules
  for select to authenticated
  using (public.is_platform_admin() or public.is_org_member(organization_id));
create policy organization_modules_write on public.organization_modules
  for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- Roles
create policy roles_select on public.roles
  for select to authenticated
  using (public.is_platform_admin() or public.is_org_member(organization_id));
create policy roles_insert on public.roles
  for insert to authenticated
  with check (public.has_org_permission(organization_id, 'roles.manage'));
create policy roles_update on public.roles
  for update to authenticated
  using (public.has_org_permission(organization_id, 'roles.manage'))
  with check (public.has_org_permission(organization_id, 'roles.manage'));
create policy roles_delete on public.roles
  for delete to authenticated
  using (public.has_org_permission(organization_id, 'roles.manage'));

-- Membresías
create policy memberships_select on public.memberships
  for select to authenticated
  using (user_id = (select auth.uid())
         or public.has_org_permission(organization_id, 'members.read'));
create policy memberships_insert on public.memberships
  for insert to authenticated
  with check (public.has_org_permission(organization_id, 'members.manage'));
create policy memberships_update on public.memberships
  for update to authenticated
  using (public.has_org_permission(organization_id, 'members.manage'))
  with check (public.has_org_permission(organization_id, 'members.manage'));
create policy memberships_delete on public.memberships
  for delete to authenticated
  using (public.has_org_permission(organization_id, 'members.manage'));

-- Perfiles: uno mismo, compañeros con permiso members.read y superadministradores.
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or public.is_platform_admin()
    or exists (
      select 1 from public.memberships m
      where m.user_id = profiles.id
        and public.has_org_permission(m.organization_id, 'members.read')
    )
  );

-- -----------------------------------------------------------------------------
-- Aceptación de invitaciones: el usuario invitado activa sus membresías
-- pendientes al iniciar sesión por primera vez.
-- -----------------------------------------------------------------------------
create or replace function public.accept_pending_invitations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected integer;
begin
  if (select auth.uid()) is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;
  update public.memberships
     set status = 'active'
   where user_id = (select auth.uid())
     and status = 'invited';
  get diagnostics affected = row_count;
  return affected;
end;
$$;
