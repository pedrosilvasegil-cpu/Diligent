-- =============================================================================
-- Pruebas del módulo de autenticación y seguridad:
-- estados de cuenta, MFA (aal2), eventos de autenticación y bloqueo por intentos.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

-- Fixtures: superadmin (con MFA), propietario de Uno, analista, usuario invitado.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'super@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'owner1@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'analyst1@test.local');
insert into auth.users (id, email, invited_at) values
  ('00000000-0000-0000-0000-00000000000d', 'nuevo@test.local', now());

select test_helpers.assert(
  (select status from public.profiles where id = '00000000-0000-0000-0000-00000000000b') = 'active',
  'un usuario creado sin invitación nace activo');
select test_helpers.assert(
  (select status from public.profiles where id = '00000000-0000-0000-0000-00000000000d') = 'invited',
  'un usuario invitado nace en estado invitado');

insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-00000000000a');
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-00000000000a', 'verified');

select test_helpers.login('00000000-0000-0000-0000-00000000000a', 'aal2');
insert into public.organizations (id, name, slug) values ('10000000-0000-0000-0000-000000000001', 'Empresa Uno', 'empresa-uno');
insert into public.memberships (organization_id, user_id, role_id)
select '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', id
from public.roles where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'owner';
insert into public.memberships (organization_id, user_id, role_id)
select '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', id
from public.roles where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'analyst';
insert into public.memberships (organization_id, user_id, role_id, status)
select '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', id, 'invited'
from public.roles where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'viewer';
select test_helpers.logout();

-- Superadministrador: MFA obligatorio también en la base de datos ---------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000a', 'aal1');
select test_helpers.assert(not public.is_platform_admin(), 'superadmin con sesión aal1 no es superadmin efectivo');
select test_helpers.assert((select count(*) from public.organizations) = 0, 'superadmin con aal1 no ve organizaciones');
select test_helpers.assert(
  (public.account_security_state() ->> 'is_platform_admin')::boolean
  and (public.account_security_state() ->> 'mfa_required')::boolean,
  'la aplicación detecta que el superadmin debe usar MFA');
select test_helpers.logout();

select test_helpers.login('00000000-0000-0000-0000-00000000000a', 'aal2');
select test_helpers.assert(public.is_platform_admin(), 'superadmin con aal2 sí es superadmin efectivo');
select test_helpers.assert((select count(*) from public.organizations) = 1, 'superadmin con aal2 ve organizaciones');
select test_helpers.logout();

-- Superadmin sin MFA configurado: tampoco es efectivo ----------------------------------
delete from auth.mfa_factors where user_id = '00000000-0000-0000-0000-00000000000a';
select test_helpers.login('00000000-0000-0000-0000-00000000000a', 'aal2');
select test_helpers.assert(not public.is_platform_admin(), 'un superadmin sin MFA verificado no accede aunque el token diga aal2');
select test_helpers.logout();
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-00000000000a', 'verified');

-- Edición de perfil: solo nombre y avatar ------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000b');
update public.profiles set full_name = 'Dueño Uno' where id = '00000000-0000-0000-0000-00000000000b';
select test_helpers.assert(
  (select full_name from public.profiles where id = '00000000-0000-0000-0000-00000000000b') = 'Dueño Uno',
  'el usuario edita su nombre');
select test_helpers.assert_fails(
  $$update public.profiles set status = 'active', full_name = 'x' where id = '00000000-0000-0000-0000-00000000000b'$$,
  'el usuario no puede cambiar su propio estado');
select test_helpers.assert_fails(
  $$update public.profiles set email = 'otro@test.local' where id = '00000000-0000-0000-0000-00000000000b'$$,
  'el usuario no puede cambiar su correo directamente');
select test_helpers.assert(
  (select count(*) from public.audit_logs where organization_id is null) = 0, 'los cambios de perfil (sin organización) no son visibles para usuarios de empresa');
select test_helpers.logout();

-- Estados de cuenta: bloqueado / inactivo pierden el acceso ---------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000b');
select test_helpers.assert((select count(*) from public.organizations) = 1, 'cuenta activa: ve su organización');
select test_helpers.assert_fails(
  $$select public.set_account_status('00000000-0000-0000-0000-00000000000c', 'blocked')$$,
  'un propietario de empresa no puede bloquear cuentas');
select test_helpers.logout();

select test_helpers.login('00000000-0000-0000-0000-00000000000a', 'aal2');
select test_helpers.assert_fails(
  $$select public.set_account_status('00000000-0000-0000-0000-00000000000a', 'blocked')$$,
  'el superadmin no puede bloquearse a sí mismo');
select test_helpers.assert_fails(
  $$select public.set_account_status('00000000-0000-0000-0000-00000000000c', 'invited')$$,
  'no se puede asignar manualmente el estado invitado');
select test_helpers.assert_fails(
  $$select public.set_account_status('00000000-0000-0000-0000-00000000000d', 'active')$$,
  'un invitado no puede activarse sin aceptar la invitación');
select public.set_account_status('00000000-0000-0000-0000-00000000000b', 'blocked', 'Actividad sospechosa');
select test_helpers.logout();

select test_helpers.login('00000000-0000-0000-0000-00000000000b');
select test_helpers.assert((select count(*) from public.organizations) = 0, 'cuenta bloqueada: no ve organizaciones');
select test_helpers.assert((select count(*) from public.third_parties) = 0, 'cuenta bloqueada: no ve terceros');
select test_helpers.assert(not public.is_org_member('10000000-0000-0000-0000-000000000001'), 'cuenta bloqueada: is_org_member es falso');
select test_helpers.assert(public.my_org_permissions('10000000-0000-0000-0000-000000000001') = '{}', 'cuenta bloqueada: sin permisos');
select test_helpers.assert((public.account_security_state() ->> 'status') = 'blocked', 'la aplicación puede leer el estado bloqueado');
select test_helpers.assert_fails(
  $$insert into public.third_parties (organization_id, name) values ('10000000-0000-0000-0000-000000000001', 'No debe')$$,
  'cuenta bloqueada: no puede escribir');
select test_helpers.logout();

select test_helpers.login('00000000-0000-0000-0000-00000000000a', 'aal2');
select test_helpers.assert(
  (select (metadata ->> 'to') from public.auth_events where event_type = 'account_status_changed' order by id desc limit 1) = 'blocked',
  'el cambio de estado queda en los eventos de autenticación');
select test_helpers.assert(
  exists (select 1 from public.audit_logs where action = 'profiles.update' and entity_id = '00000000-0000-0000-0000-00000000000b'),
  'el cambio de estado queda en la auditoría');
select public.set_account_status('00000000-0000-0000-0000-00000000000b', 'inactive');
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-00000000000b');
select test_helpers.assert((select count(*) from public.organizations) = 0, 'cuenta inactiva: no ve organizaciones');
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-00000000000a', 'aal2');
select public.set_account_status('00000000-0000-0000-0000-00000000000b', 'active');
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-00000000000b');
select test_helpers.assert((select count(*) from public.organizations) = 1, 'cuenta reactivada: recupera el acceso');
select test_helpers.logout();

-- Invitación: la cuenta pasa de invitada a activa -------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000d');
select test_helpers.assert((select count(*) from public.organizations) = 0, 'invitado sin aceptar: sin acceso');
select test_helpers.assert(public.accept_pending_invitations() = 1, 'el invitado acepta su invitación');
select test_helpers.assert((public.account_security_state() ->> 'status') = 'active', 'la cuenta pasa a activa');
select test_helpers.assert((select count(*) from public.organizations) = 1, 'el invitado accede tras aceptar');
select test_helpers.assert(
  exists (select 1 from public.auth_events where event_type = 'invitation_accepted'),
  'la aceptación queda registrada');
select test_helpers.logout();

-- MFA en RLS: usuario con segundo factor ------------------------------------------------------
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-00000000000c', 'verified');
select test_helpers.login('00000000-0000-0000-0000-00000000000c', 'aal1');
select test_helpers.assert((select count(*) from public.organizations) = 0, 'con MFA activado y sesión aal1 no se ve ningún dato');
select test_helpers.assert(not public.is_org_member('10000000-0000-0000-0000-000000000001'), 'aal1 con MFA: no es miembro efectivo');
select test_helpers.assert((public.account_security_state() ->> 'has_mfa')::boolean, 'la aplicación sabe que tiene MFA');
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-00000000000c', 'aal2');
select test_helpers.assert((select count(*) from public.organizations) = 1, 'con sesión aal2 se accede normalmente');
select test_helpers.logout();

-- Organización que exige MFA -----------------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000a', 'aal2');
update public.organization_settings set require_mfa = true where organization_id = '10000000-0000-0000-0000-000000000001';
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-00000000000b');
select test_helpers.assert((select count(*) from public.organizations) = 0, 'org con MFA obligatorio: usuario sin MFA queda sin acceso');
select test_helpers.assert((public.account_security_state() ->> 'mfa_required')::boolean, 'la aplicación sabe que debe pedirle activar MFA');
select test_helpers.logout();
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-00000000000b', 'verified');
select test_helpers.login('00000000-0000-0000-0000-00000000000b', 'aal2');
select test_helpers.assert((select count(*) from public.organizations) = 1, 'tras activar MFA recupera el acceso');
select test_helpers.logout();

-- Eventos de autenticación ------------------------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000c', 'aal2');
select public.log_auth_event('password_changed', true, '203.0.113.5', 'Mozilla', '{"x":1}');
select test_helpers.assert(
  (select count(*) from public.auth_events where event_type = 'password_changed') = 1, 'el usuario registra sus eventos');
select test_helpers.assert(
  (select count(*) from public.auth_events where user_id <> '00000000-0000-0000-0000-00000000000c') = 0,
  'el usuario solo ve sus propios eventos');
select test_helpers.assert_fails(
  $$select public.log_auth_event('account_status_changed')$$, 'el usuario no puede falsificar eventos de sistema');
select test_helpers.assert_fails(
  $$insert into public.auth_events (user_id, event_type) values ('00000000-0000-0000-0000-00000000000c', 'sign_in')$$,
  'no se puede insertar directamente en auth_events');
select test_helpers.assert_fails(
  $$delete from public.auth_events$$, 'el usuario no puede borrar eventos');
select test_helpers.assert_fails(
  $$select public.log_auth_event_system(null, 'x@test.local', 'sign_in_failed')$$,
  'el usuario no puede usar la función de eventos de sistema');
select test_helpers.assert_fails(
  $$select public.login_lock_status('x@test.local')$$, 'el usuario no puede consultar bloqueos de otros');
select test_helpers.logout();

select test_helpers.login(null);
select test_helpers.assert_fails(
  $$select public.log_auth_event('sign_in')$$, 'un anónimo no puede registrar eventos');
select test_helpers.assert_fails(
  $$select public.log_auth_event_system(null, 'x@test.local', 'sign_in_failed')$$, 'un anónimo no puede usar la función de sistema');
select test_helpers.assert_fails($$select count(*) from public.auth_events$$, 'un anónimo no puede leer eventos');
select test_helpers.logout();

select test_helpers.login('00000000-0000-0000-0000-00000000000a', 'aal2');
select test_helpers.assert(
  (select count(distinct user_id) from public.auth_events) > 1, 'el superadmin ve los eventos de todos los usuarios');
select test_helpers.logout();
select test_helpers.assert_fails(
  $$update public.auth_events set success = false$$, 'ni un rol privilegiado modifica eventos');

-- Bloqueo por intentos fallidos (service_role simulado con el rol postgres) ---------------------------
select test_helpers.assert(
  not (public.login_lock_status('victima@test.local') ->> 'locked')::boolean, 'sin fallos no hay bloqueo');
do $$ begin
  for i in 1..4 loop
    perform public.log_auth_event_system(null, 'victima@test.local', 'sign_in_failed', false, '198.51.100.1', 'curl');
  end loop;
end $$;
select test_helpers.assert(
  not (public.login_lock_status('victima@test.local') ->> 'locked')::boolean, '4 fallos: aún no se bloquea');
select public.log_auth_event_system(null, 'victima@test.local', 'sign_in_failed', false);
select test_helpers.assert(
  (public.login_lock_status('victima@test.local') ->> 'locked')::boolean, '5 fallos: cuenta bloqueada temporalmente');
select test_helpers.assert(
  (public.login_lock_status('victima@test.local') ->> 'retry_after_seconds')::int between 1 and 900,
  'se informa el tiempo de espera restante');
select test_helpers.assert(
  not (public.login_lock_status('VICTIMA@test.local') ->> 'locked')::boolean = false,
  'el bloqueo no distingue mayúsculas del correo');
select test_helpers.assert(
  not (public.login_lock_status('otro@test.local') ->> 'locked')::boolean, 'el bloqueo es por correo');
select public.log_auth_event_system(null, 'victima@test.local', 'sign_in', true);
select test_helpers.assert(
  not (public.login_lock_status('victima@test.local') ->> 'locked')::boolean, 'un inicio exitoso reinicia el contador');

-- Ventana expirada: fallos antiguos no cuentan (se simula retrocediendo la fecha) ----------------
alter table public.auth_events disable trigger auth_events_immutable;
do $$ begin
  for i in 1..5 loop
    perform public.log_auth_event_system(null, 'antiguo@test.local', 'sign_in_failed', false);
  end loop;
end $$;
update public.auth_events set created_at = now() - interval '20 minutes' where email = 'antiguo@test.local';
alter table public.auth_events enable trigger auth_events_immutable;
select test_helpers.assert(
  not (public.login_lock_status('antiguo@test.local') ->> 'locked')::boolean, 'los fallos fuera de la ventana de 15 min no bloquean');

-- MFA: contador independiente ------------------------------------------------------------------------
do $$ begin
  for i in 1..5 loop
    perform public.log_auth_event_system(null, 'mfa@test.local', 'mfa_failed', false);
  end loop;
end $$;
select test_helpers.assert(
  (public.login_lock_status('mfa@test.local', 'mfa_failed', 'mfa_verified') ->> 'locked')::boolean, 'MFA: 5 códigos incorrectos bloquean');
select test_helpers.assert(
  not (public.login_lock_status('mfa@test.local') ->> 'locked')::boolean, 'los fallos de MFA no afectan al bloqueo de contraseña');

\echo 'Todas las pruebas de autenticación y seguridad pasaron.'
rollback;
