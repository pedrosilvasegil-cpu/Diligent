-- =============================================================================
-- 20261202000500_auth_security.sql
-- Módulo de autenticación y seguridad:
--   · estado de la cuenta (invitado, activo, bloqueado, inactivo) aplicado en RLS
--   · autenticación multifactor (MFA) aplicada en RLS (aal2) y obligatoria para
--     superadministradores y para organizaciones que lo exijan
--   · registro inmutable de eventos de autenticación
--   · bloqueo temporal por intentos fallidos de inicio de sesión
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Estado de la cuenta
-- -----------------------------------------------------------------------------
create type public.account_status as enum ('invited', 'active', 'blocked', 'inactive');

alter table public.profiles
  add column status            public.account_status not null default 'active',
  add column status_changed_at timestamptz,
  add column status_changed_by uuid references public.profiles (id) on delete set null;

comment on column public.profiles.status is
  'invited: pendiente de aceptar · active · blocked: bloqueada por seguridad · inactive: dada de baja. Solo "active" accede a datos.';

-- Los usuarios solo pueden editar su nombre y avatar; el estado y el correo
-- se cambian únicamente mediante funciones controladas.
revoke update on public.profiles from authenticated, anon;
grant update (full_name, avatar_url) on public.profiles to authenticated;

create trigger audit_profiles
  after update on public.profiles
  for each row execute function public.audit_row_change();

-- Los usuarios creados por invitación nacen en estado "invited".
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, status)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    case when new.invited_at is not null then 'invited'::public.account_status
         else 'active'::public.account_status end
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Organizaciones que exigen MFA a todos sus usuarios
-- -----------------------------------------------------------------------------
alter table public.organization_settings
  add column require_mfa boolean not null default false;

-- -----------------------------------------------------------------------------
-- Funciones de estado de cuenta y MFA (SECURITY DEFINER, search_path vacío)
-- -----------------------------------------------------------------------------
create or replace function public.account_is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'active'
  );
$$;

create or replace function public.has_verified_mfa()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.mfa_factors f
    where f.user_id = (select auth.uid()) and f.status = 'verified'
  );
$$;

-- Un usuario con MFA activado solo accede a datos con una sesión aal2
-- (segundo factor verificado en esta sesión).
create or replace function public.mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not public.has_verified_mfa()
         or coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2';
$$;

-- Condición base de acceso a datos de negocio: cuenta activa y MFA satisfecho.
create or replace function public.access_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.account_is_active() and public.mfa_ok();
$$;

-- Si la organización exige MFA, el usuario debe tenerlo configurado.
create or replace function public.org_mfa_ok(org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_verified_mfa()
         or not coalesce((
              select s.require_mfa from public.organization_settings s
              where s.organization_id = org_id
            ), false);
$$;

-- ¿Figura en platform_admins y la cuenta está activa? (sin exigir MFA; la usa la
-- aplicación para saber que debe pedir la activación de MFA).
create or replace function public.is_platform_admin_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.account_is_active() and exists (
    select 1 from public.platform_admins pa
    where pa.user_id = (select auth.uid())
  );
$$;

-- Superadministrador efectivo: requiere cuenta activa, MFA verificado y sesión aal2.
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_platform_admin_account()
         and public.has_verified_mfa()
         and coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2';
$$;

create or replace function public.is_org_member(org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.access_ok() and public.org_mfa_ok(org_id) and exists (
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
  select public.is_platform_admin() or (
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

create or replace function public.has_org_role(org_id uuid, role_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.access_ok() and public.org_mfa_ok(org_id) and exists (
    select 1
    from public.memberships m
    join public.roles r on r.id = m.role_id
    where m.organization_id = org_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and r.key = role_key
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
    when public.is_platform_admin() then (select array_agg(key order by key) from public.permissions)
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

create or replace function public.is_third_party_user(tp_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.access_ok() and exists (
    select 1
    from public.third_party_users u
    join public.organizations o on o.id = u.organization_id
    where u.third_party_id = tp_id
      and u.user_id = (select auth.uid())
      and o.status = 'active'
  );
$$;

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
             case when write_access then 'documents.manage' else 'documents.read' end) then true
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

-- Estado de seguridad del usuario actual (no exige MFA: lo usa la aplicación
-- para decidir si debe pedir el segundo factor o su activación).
create or replace function public.account_security_state()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object(
      'status', p.status,
      'has_mfa', public.has_verified_mfa(),
      'aal', coalesce((select auth.jwt()) ->> 'aal', 'aal1'),
      'is_platform_admin', public.is_platform_admin_account(),
      'mfa_required', public.is_platform_admin_account() or exists (
        select 1
        from public.memberships m
        join public.organization_settings s on s.organization_id = m.organization_id
        where m.user_id = p.id and m.status = 'active' and s.require_mfa
      )
    )
    from public.profiles p
    where p.id = (select auth.uid())
  ), '{}'::jsonb);
$$;

-- -----------------------------------------------------------------------------
-- Eventos de autenticación
-- -----------------------------------------------------------------------------
create type public.auth_event_type as enum (
  'sign_in', 'sign_in_failed', 'sign_out', 'session_expired', 'sessions_revoked', 'lockout',
  'password_reset_requested', 'password_changed', 'email_change_requested',
  'invitation_sent', 'invitation_accepted',
  'mfa_enrolled', 'mfa_unenrolled', 'mfa_verified', 'mfa_failed', 'mfa_reset',
  'account_status_changed'
);

create table public.auth_events (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles (id) on delete set null,
  email       extensions.citext,
  event_type  public.auth_event_type not null,
  success     boolean not null default true,
  ip          text,
  user_agent  text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

comment on table public.auth_events is
  'Eventos de autenticación inmutables. Se escriben solo con log_auth_event / log_auth_event_system.';

create index auth_events_user_idx  on public.auth_events (user_id, created_at desc);
create index auth_events_email_idx on public.auth_events (email, created_at desc);
create index auth_events_type_idx  on public.auth_events (event_type, created_at desc);

alter table public.auth_events enable row level security;
revoke all on public.auth_events from anon, authenticated;
grant select on public.auth_events to authenticated;

-- Cada usuario ve sus propios eventos; el superadministrador ve todos.
create policy auth_events_select on public.auth_events
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_platform_admin());

create or replace function public.prevent_auth_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Única excepción: la FK "on delete set null" al eliminar un perfil.
  if tg_op = 'UPDATE'
     and old.user_id is not null and new.user_id is null
     and (to_jsonb(new) - 'user_id') = (to_jsonb(old) - 'user_id')
     and not exists (select 1 from public.profiles p where p.id = old.user_id) then
    return new;
  end if;
  raise exception 'El registro de eventos de autenticación es inmutable' using errcode = '42501';
end;
$$;

create trigger auth_events_immutable
  before update or delete on public.auth_events
  for each row execute function public.prevent_auth_event_mutation();

-- Eventos del propio usuario autenticado (inicio y cierre de sesión, cambios de
-- contraseña, MFA...). Los eventos de sistema no se pueden falsificar desde aquí.
create or replace function public.log_auth_event(
  p_event_type public.auth_event_type,
  p_success boolean default true,
  p_ip text default null,
  p_user_agent text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  new_id bigint;
begin
  if uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;
  if p_event_type not in ('sign_in', 'sign_out', 'session_expired', 'sessions_revoked',
                          'password_changed', 'email_change_requested',
                          'mfa_enrolled', 'mfa_unenrolled', 'mfa_verified', 'mfa_failed') then
    raise exception 'Tipo de evento no permitido' using errcode = '42501';
  end if;

  insert into public.auth_events (user_id, email, event_type, success, ip, user_agent, metadata)
  values (
    uid,
    (select p.email from public.profiles p where p.id = uid),
    p_event_type, p_success, left(p_ip, 64), left(p_user_agent, 400),
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- Eventos de sistema (intentos fallidos sin sesión, bloqueos, invitaciones...).
-- SOLO service_role: la aplicación la invoca desde el servidor.
create or replace function public.log_auth_event_system(
  p_user_id uuid,
  p_email extensions.citext,
  p_event_type public.auth_event_type,
  p_success boolean default true,
  p_ip text default null,
  p_user_agent text default null,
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
  insert into public.auth_events (user_id, email, event_type, success, ip, user_agent, metadata)
  values (
    p_user_id,
    coalesce(p_email, (select p.email from public.profiles p where p.id = p_user_id)),
    p_event_type, p_success, left(p_ip, 64), left(p_user_agent, 400),
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into new_id;
  return new_id;
end;
$$;

revoke execute on function public.log_auth_event_system(uuid, extensions.citext, public.auth_event_type, boolean, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.log_auth_event_system(uuid, extensions.citext, public.auth_event_type, boolean, text, text, jsonb)
  to service_role;

-- Bloqueo temporal por intentos fallidos consecutivos. Cuenta los fallos de la
-- ventana posteriores al último éxito. Devuelve {locked, retry_after_seconds}.
-- Sirve para inicio de sesión (sign_in_failed / sign_in) y para MFA (mfa_failed / mfa_verified).
create or replace function public.login_lock_status(
  p_email extensions.citext,
  p_fail_event public.auth_event_type default 'sign_in_failed',
  p_ok_event public.auth_event_type default 'sign_in',
  p_max_attempts int default 5,
  p_window interval default interval '15 minutes'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  last_ok timestamptz;
  fails timestamptz[];
  n int;
  retry int;
begin
  select max(e.created_at) into last_ok
  from public.auth_events e
  where e.email operator(extensions.=) p_email and e.event_type = p_ok_event and e.success;

  select coalesce(array_agg(e.created_at order by e.created_at), '{}') into fails
  from public.auth_events e
  where e.email operator(extensions.=) p_email  -- citext: sin distinguir mayúsculas (search_path vacío)
    and e.event_type = p_fail_event
    and e.created_at > greatest(now() - p_window, coalesce(last_ok, '-infinity'::timestamptz));

  n := coalesce(array_length(fails, 1), 0);
  if n >= p_max_attempts then
    retry := greatest(1, ceil(extract(epoch from (fails[n - p_max_attempts + 1] + p_window - now()))))::int;
    return jsonb_build_object('locked', true, 'retry_after_seconds', retry);
  end if;
  return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
end;
$$;

revoke execute on function public.login_lock_status(extensions.citext, public.auth_event_type, public.auth_event_type, int, interval)
  from public, anon, authenticated;
grant execute on function public.login_lock_status(extensions.citext, public.auth_event_type, public.auth_event_type, int, interval)
  to service_role;

-- -----------------------------------------------------------------------------
-- Cambio de estado de cuenta (solo superadministrador) y aceptación de invitación
-- -----------------------------------------------------------------------------
create or replace function public.set_account_status(
  p_user_id uuid,
  p_status public.account_status,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  old_status public.account_status;
begin
  if not public.is_platform_admin() then
    raise exception 'Solo un superadministrador puede cambiar el estado de una cuenta' using errcode = '42501';
  end if;
  if p_user_id = actor then
    raise exception 'No puede cambiar el estado de su propia cuenta' using errcode = '42501';
  end if;
  if p_status = 'invited' then
    raise exception 'El estado "invitado" solo se asigna al invitar a un usuario';
  end if;

  select status into old_status from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'La cuenta no existe';
  end if;
  if old_status = 'invited' and p_status = 'active' then
    raise exception 'Un usuario invitado debe aceptar primero su invitación';
  end if;

  update public.profiles
     set status = p_status, status_changed_at = now(), status_changed_by = actor
   where id = p_user_id;

  insert into public.auth_events (user_id, email, event_type, metadata)
  select p.id, p.email, 'account_status_changed',
         jsonb_build_object('from', old_status, 'to', p_status, 'reason', p_reason, 'by', actor)
  from public.profiles p where p.id = p_user_id;
end;
$$;

create or replace function public.accept_pending_invitations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  affected integer;
  activated integer;
begin
  if uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;

  update public.memberships
     set status = 'active'
   where user_id = uid
     and status = 'invited';
  get diagnostics affected = row_count;

  -- Solo una cuenta invitada pasa a activa; una bloqueada o inactiva no cambia.
  update public.profiles set status = 'active' where id = uid and status = 'invited';
  get diagnostics activated = row_count;

  if activated > 0 then
    insert into public.auth_events (user_id, email, event_type, metadata)
    select p.id, p.email, 'invitation_accepted', jsonb_build_object('memberships', affected)
    from public.profiles p where p.id = uid;
  end if;
  return affected;
end;
$$;
