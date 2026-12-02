-- =============================================================================
-- Pruebas de aislamiento multiempresa y autorización (RLS).
-- Ejecutar con: npm run test:db  (ver DATABASE.md)
-- Cada aserción lanza una excepción si falla; el script termina con ON_ERROR_STOP.
-- Todo ocurre dentro de una transacción que se revierte al final.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create schema if not exists test_helpers;

create or replace function test_helpers.login(user_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(user_id::text, ''), true);
  if user_id is null then
    execute 'set local role anon';
  else
    execute 'set local role authenticated';
  end if;
end $$;

create or replace function test_helpers.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

create or replace function test_helpers.assert(condition boolean, message text) returns void language plpgsql as $$
begin
  if condition is not true then
    raise exception 'ASSERTION FAILED: %', message;
  end if;
  raise notice 'ok - %', message;
end $$;

create or replace function test_helpers.assert_fails(statement text, message text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    raise notice 'ok - % (%)', message, sqlerrm;
    return;
  end;
  raise exception 'ASSERTION FAILED (no error raised): %', message;
end $$;

grant usage on schema test_helpers to anon, authenticated;
grant execute on all functions in schema test_helpers to anon, authenticated;

-- Fixtures ---------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'super@test.local', '{"full_name":"Super Admin"}'),
  ('00000000-0000-0000-0000-00000000000b', 'owner1@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000000c', 'analyst2@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000000d', 'vendor1@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000000e', 'viewer1@test.local', '{}'),
  ('00000000-0000-0000-0000-00000000000f', 'invited1@test.local', '{}');

select test_helpers.assert((select count(*) from public.profiles) = 6, 'los perfiles se crean automáticamente');

insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-00000000000a');

-- El superadministrador crea dos organizaciones.
select test_helpers.login('00000000-0000-0000-0000-00000000000a');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Empresa Uno', 'empresa-uno'),
  ('10000000-0000-0000-0000-000000000002', 'Empresa Dos', 'empresa-dos');

select test_helpers.assert(
  (select count(*) from public.roles where organization_id = '10000000-0000-0000-0000-000000000001') = 5,
  'se crean 5 roles de sistema por organización');
select test_helpers.assert(
  exists (select 1 from public.organization_settings where organization_id = '10000000-0000-0000-0000-000000000002'),
  'se crea la configuración de la organización');

insert into public.memberships (organization_id, user_id, role_id)
select '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', id
from public.roles where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'owner';
insert into public.memberships (organization_id, user_id, role_id)
select '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c', id
from public.roles where organization_id = '10000000-0000-0000-0000-000000000002' and key = 'analyst';
insert into public.memberships (organization_id, user_id, role_id)
select '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000e', id
from public.roles where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'viewer';
insert into public.memberships (organization_id, user_id, role_id, status)
select '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000f', id, 'invited'
from public.roles where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'analyst';

insert into public.third_parties (id, organization_id, name) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Proveedor de Uno'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'Proveedor de Dos');
insert into public.third_party_users (third_party_id, organization_id, user_id) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d');
select test_helpers.logout();

select set_config('test.org2_role',
  (select id::text from public.roles where organization_id = '10000000-0000-0000-0000-000000000002' and key = 'viewer'), false);

-- Anónimo ----------------------------------------------------------------------
select test_helpers.login(null);
select test_helpers.assert((select count(*) from public.organizations) = 0, 'anónimo no ve organizaciones');
select test_helpers.assert((select count(*) from public.third_parties) = 0, 'anónimo no ve terceros');
select test_helpers.logout();

-- Aislamiento entre empresas -----------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000b');
select test_helpers.assert((select count(*) from public.organizations) = 1, 'owner de Uno ve solo su organización');
select test_helpers.assert((select count(*) from public.third_parties) = 1, 'owner de Uno ve solo terceros de Uno');
select test_helpers.assert((select count(*) from public.roles where organization_id = '10000000-0000-0000-0000-000000000002') = 0, 'owner de Uno no ve roles de Dos');
select test_helpers.assert(
  (select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000c') = 0,
  'owner de Uno no ve perfiles de usuarios de Dos');
select test_helpers.assert_fails(
  $$insert into public.third_parties (organization_id, name) values ('10000000-0000-0000-0000-000000000002', 'Intruso')$$,
  'owner de Uno no puede crear terceros en Dos');
select test_helpers.assert_fails(
  $$insert into public.organizations (name, slug) values ('Nueva', 'nueva')$$,
  'un usuario de empresa no puede crear organizaciones');
select test_helpers.assert_fails(
  $$update public.organizations set status = 'suspended' where id = '10000000-0000-0000-0000-000000000001'$$,
  'el owner no puede suspender su propia organización');
update public.organizations set legal_name = 'Empresa Uno S.A.S.' where id = '10000000-0000-0000-0000-000000000001';
select test_helpers.assert(
  (select legal_name from public.organizations where id = '10000000-0000-0000-0000-000000000001') = 'Empresa Uno S.A.S.',
  'el owner puede editar los datos de su organización');
update public.organizations set legal_name = 'hack' where id = '10000000-0000-0000-0000-000000000002';
select test_helpers.assert(
  (select count(*) from public.audit_logs where metadata::text like '%hack%') = 0,
  'el owner de Uno no puede modificar Dos (0 filas afectadas)');
select test_helpers.assert(
  (select count(*) from public.audit_logs where organization_id = '10000000-0000-0000-0000-000000000001') > 0,
  'el owner ve la auditoría de su organización');
select test_helpers.assert(
  (select count(*) from public.audit_logs where organization_id = '10000000-0000-0000-0000-000000000002') = 0,
  'el owner no ve la auditoría de otra organización');
select test_helpers.assert_fails(
  $$update public.roles set permissions = '{}' where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'viewer'$$,
  'los roles de sistema son inmutables');
insert into public.roles (organization_id, key, name, permissions)
values ('10000000-0000-0000-0000-000000000001', 'auditor', 'Auditor externo', array['audit.read']);
select test_helpers.assert_fails(
  $$insert into public.roles (organization_id, key, name, permissions) values ('10000000-0000-0000-0000-000000000001', 'x', 'Rol X', array['inventado.permiso'])$$,
  'no se aceptan permisos fuera del catálogo');
select test_helpers.assert_fails(
  $$insert into public.memberships (organization_id, user_id, role_id)
    values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c',
            current_setting('test.org2_role')::uuid)$$,
  'no se puede asignar un rol de otra organización');
delete from public.audit_logs;
select test_helpers.assert(
  (select count(*) from public.audit_logs) > 0, 'un usuario no puede borrar la auditoría (RLS)');
select test_helpers.logout();
select test_helpers.assert_fails(
  $$delete from public.audit_logs$$,
  'ni siquiera un rol privilegiado puede borrar la auditoría (trigger)');

-- Permisos por rol ---------------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000e');
select test_helpers.assert((select count(*) from public.third_parties) = 1, 'viewer ve terceros de su organización');
select test_helpers.assert_fails(
  $$insert into public.third_parties (organization_id, name) values ('10000000-0000-0000-0000-000000000001', 'No permitido')$$,
  'viewer no puede crear terceros');
select test_helpers.assert((select count(*) from public.audit_logs) = 0, 'viewer no ve auditoría');
select test_helpers.assert(
  (select count(*) from public.memberships) = 1, 'viewer solo ve su propia membresía');
select test_helpers.assert(
  public.my_org_permissions('10000000-0000-0000-0000-000000000001') = array['organization.read','third_parties.read','documents.read'],
  'my_org_permissions devuelve los permisos del rol');
select test_helpers.logout();

-- Escalamiento de privilegios ------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000a');
-- El superadmin otorga a "viewer1" un rol admin para probar la guarda del rol owner.
update public.memberships set role_id = (
  select id from public.roles where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'admin')
where user_id = '00000000-0000-0000-0000-00000000000e';
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-00000000000e');
select test_helpers.assert_fails(
  $$update public.memberships set role_id = (select id from public.roles where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'owner')
    where user_id = '00000000-0000-0000-0000-00000000000f'$$,
  'un admin no puede otorgar el rol owner');
select test_helpers.assert_fails(
  $$delete from public.memberships where user_id = '00000000-0000-0000-0000-00000000000b'$$,
  'un admin no puede eliminar a un owner');
select test_helpers.assert_fails(
  $$update public.memberships set status = 'disabled' where user_id = '00000000-0000-0000-0000-00000000000e'$$,
  'nadie puede modificar su propia membresía');
select test_helpers.logout();

-- Invitaciones ----------------------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000f');
select test_helpers.assert((select count(*) from public.organizations) = 0, 'un invitado pendiente aún no ve la organización');
select test_helpers.assert(public.accept_pending_invitations() = 1, 'el invitado acepta su invitación');
select test_helpers.assert((select count(*) from public.organizations) = 1, 'tras aceptar, ve su organización');
select test_helpers.logout();

-- Portal de terceros -----------------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000d');
select test_helpers.assert((select count(*) from public.third_parties) = 1, 'el usuario externo ve solo su tercero');
select test_helpers.assert((select count(*) from public.organizations) = 0, 'el usuario externo no ve la organización');
select test_helpers.assert((select count(*) from public.memberships) = 0, 'el usuario externo no ve membresías');
insert into public.documents (organization_id, third_party_id, storage_path, file_name, mime_type, size_bytes)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
        '10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/a-rut.pdf', 'rut.pdf', 'application/pdf', 1024);
select test_helpers.assert_fails(
  $$insert into public.documents (organization_id, third_party_id, storage_path, file_name, mime_type, size_bytes)
    values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002',
            '10000000-0000-0000-0000-000000000002/20000000-0000-0000-0000-000000000002/x.pdf', 'x.pdf', 'application/pdf', 10)$$,
  'el usuario externo no puede subir documentos a otro tercero');
select test_helpers.assert(
  public.can_access_document_path('10000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000001/a-rut.pdf', true),
  'storage: el usuario externo puede escribir en la carpeta de su tercero');
select test_helpers.assert(
  not public.can_access_document_path('10000000-0000-0000-0000-000000000001/org/interno.pdf', false),
  'storage: el usuario externo no accede a documentos internos');
select test_helpers.assert(
  not public.can_access_document_path('../../etc/passwd', false),
  'storage: rutas inválidas se rechazan');
select test_helpers.logout();

select test_helpers.login('00000000-0000-0000-0000-00000000000c');
select test_helpers.assert((select count(*) from public.documents) = 0, 'otra empresa no ve los documentos');
select test_helpers.assert(
  not public.can_access_document_path('10000000-0000-0000-0000-000000000001/org/interno.pdf', false),
  'storage: otra empresa no accede a la carpeta de Uno');
select test_helpers.logout();

-- Suspensión ---------------------------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000a');
update public.organizations set status = 'suspended' where id = '10000000-0000-0000-0000-000000000001';
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-00000000000b');
select test_helpers.assert((select count(*) from public.third_parties) = 0, 'una organización suspendida pierde el acceso a sus datos');
select test_helpers.logout();

-- Borrado en cascada conserva la auditoría ------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-00000000000a');
delete from public.organizations where id = '10000000-0000-0000-0000-000000000002';
select test_helpers.assert(
  exists (select 1 from public.audit_logs where action = 'organizations.delete'),
  'el borrado de una organización queda auditado');
select test_helpers.logout();

\echo 'Todas las pruebas de RLS pasaron.'
rollback;
