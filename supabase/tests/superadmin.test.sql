-- =============================================================================
-- Pruebas del módulo de superadministrador: límites, administrador principal,
-- suspensión, métricas agregadas y confidencialidad de los datos de clientes.
-- Datos exclusivamente ficticios. Todo se revierte al final.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'super@ficticio.test', '{"full_name":"Superadmin Ficticio"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'dueno.alfa@ficticio.test', '{}'),
  ('00000000-0000-0000-0000-0000000000a3', 'analista.alfa@ficticio.test', '{}'),
  ('00000000-0000-0000-0000-0000000000a4', 'dueno.beta@ficticio.test', '{}'),
  ('00000000-0000-0000-0000-0000000000a5', 'admin.beta@ficticio.test', '{}'),
  ('00000000-0000-0000-0000-0000000000a6', 'externo@ficticio.test', '{}');
update public.profiles set status = 'active';
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-0000000000a1', 'verified');

-- Dos empresas independientes creadas por el superadministrador.
select test_helpers.login('00000000-0000-0000-0000-0000000000a1', 'aal2');
insert into public.organizations (id, name, slug, max_users, max_storage_mb) values
  ('30000000-0000-0000-0000-00000000000a', 'Alfa Ficticia S.A.', 'alfa-ficticia', 3, 1),
  ('30000000-0000-0000-0000-00000000000b', 'Beta Ficticia S.A.S.', 'beta-ficticia', null, null);

insert into public.memberships (organization_id, user_id, role_id)
select o.id, v.usr, r.id from (values
  ('30000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0000-0000000000a2'::uuid, 'owner'),
  ('30000000-0000-0000-0000-00000000000a'::uuid, '00000000-0000-0000-0000-0000000000a3'::uuid, 'analyst'),
  ('30000000-0000-0000-0000-00000000000b'::uuid, '00000000-0000-0000-0000-0000000000a4'::uuid, 'owner'),
  ('30000000-0000-0000-0000-00000000000b'::uuid, '00000000-0000-0000-0000-0000000000a5'::uuid, 'admin')
) v(org, usr, rk)
join public.organizations o on o.id = v.org
join public.roles r on r.organization_id = o.id and r.key = v.rk;
select test_helpers.logout();
-- Módulo de debida diligencia contratado para las empresas de la prueba (el superadministrador lo activa en la aplicación).
insert into public.organization_modules (organization_id, module_key, enabled)
select id, 'third_party_dd', true from public.organizations
on conflict (organization_id, module_key) do update set enabled = true;

-- Datos de negocio de cada empresa (los crean sus propios usuarios).
select test_helpers.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
insert into public.third_parties (id, organization_id, name) values
  ('40000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 'Proveedor Confidencial Alfa');
insert into public.documents (organization_id, third_party_id, storage_path, file_name, mime_type, size_bytes)
values ('30000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-00000000000a',
  '30000000-0000-0000-0000-00000000000a/40000000-0000-0000-0000-00000000000a/d1-informe.pdf',
  'informe.pdf', 'application/pdf', 600000);
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-0000000000a4', 'aal1');
insert into public.third_parties (id, organization_id, name) values
  ('40000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 'Proveedor Confidencial Beta');
insert into public.documents (organization_id, third_party_id, storage_path, file_name, mime_type, size_bytes)
values ('30000000-0000-0000-0000-00000000000b', '40000000-0000-0000-0000-00000000000b',
  '30000000-0000-0000-0000-00000000000b/40000000-0000-0000-0000-00000000000b/d1-contrato.pdf',
  'contrato.pdf', 'application/pdf', 900000);
select test_helpers.logout();

-- Confidencialidad ---------------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-0000000000a1', 'aal2');
select test_helpers.assert((select count(*) from public.third_parties) = 0,
  'el superadministrador no ve terceros de ninguna empresa');
select test_helpers.assert((select count(*) from public.documents) = 0,
  'el superadministrador no ve documentos de ninguna empresa');
select test_helpers.assert(
  not public.can_access_document_path('30000000-0000-0000-0000-00000000000a/org/x.pdf', false),
  'el superadministrador no accede a archivos de Storage de clientes');
select test_helpers.assert_fails(
  $$insert into public.third_parties (organization_id, name) values ('30000000-0000-0000-0000-00000000000a', 'Intruso')$$,
  'el superadministrador no puede crear terceros en una empresa');
select test_helpers.assert(
  public.my_org_permissions('30000000-0000-0000-0000-00000000000a')
    = array['organization.view','organization.edit','members.view','members.create','members.edit','members.admin'],
  'el superadministrador solo ejerce permisos de administración de la cuenta');
select test_helpers.assert(
  not exists (select 1 from public.audit_logs where entity_type in ('third_parties','documents')),
  'la auditoría de terceros y documentos no es visible para el superadministrador');
select test_helpers.assert(
  exists (select 1 from public.audit_logs where entity_type = 'organizations' and action = 'organizations.insert'),
  'sí ve la auditoría de administración (alta de organizaciones)');
select test_helpers.logout();

-- El propietario de cada empresa sí ve sus datos (y solo los suyos).
select test_helpers.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select test_helpers.assert((select count(*) from public.third_parties) = 1
  and (select name from public.third_parties) = 'Proveedor Confidencial Alfa',
  'Alfa ve únicamente sus terceros');
select test_helpers.logout();

-- Métricas agregadas -------------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-0000000000a1', 'aal2');
select test_helpers.assert((public.platform_dashboard() ->> 'organizations')::int = 2
  and (public.platform_dashboard() ->> 'active_organizations')::int = 2
  and (public.platform_dashboard() ->> 'suspended_organizations')::int = 0,
  'el panel cuenta empresas activas y suspendidas');
select test_helpers.assert((public.platform_dashboard() ->> 'storage_bytes')::bigint = 1500000
  and (public.platform_dashboard() ->> 'documents')::int = 2,
  'el panel suma el almacenamiento de todas las empresas');
select test_helpers.assert((public.platform_dashboard() ->> 'users')::int = 6, 'el panel cuenta usuarios registrados');
select test_helpers.assert(
  (select storage_bytes from public.platform_org_metrics() where organization_id = '30000000-0000-0000-0000-00000000000a') = 600000
  and (select storage_bytes from public.platform_org_metrics() where organization_id = '30000000-0000-0000-0000-00000000000b') = 900000
  and (select members_total from public.platform_org_metrics() where organization_id = '30000000-0000-0000-0000-00000000000a') = 2
  and (select third_parties from public.platform_org_metrics() where organization_id = '30000000-0000-0000-0000-00000000000b') = 1,
  'los indicadores por empresa son independientes');
select test_helpers.logout();

select test_helpers.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select test_helpers.assert_fails($$select public.platform_dashboard()$$, 'un propietario no accede al panel de plataforma');
select test_helpers.assert_fails($$select * from public.platform_org_metrics()$$, 'un propietario no accede a métricas globales');
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-0000000000a1', 'aal1');
select test_helpers.assert_fails($$select public.platform_dashboard()$$, 'el superadministrador sin MFA (aal1) no accede al panel');
select test_helpers.logout();
select test_helpers.login(null);
select test_helpers.assert_fails($$select public.platform_dashboard()$$, 'un anónimo no accede al panel');
select test_helpers.logout();

-- Límites controlados solo por el superadministrador ---------------------------------
select test_helpers.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select test_helpers.assert_fails(
  $$update public.organizations set max_users = 1000 where id = '30000000-0000-0000-0000-00000000000a'$$,
  'el propietario no puede ampliar su propio límite de usuarios');
select test_helpers.assert_fails(
  $$update public.organizations set max_storage_mb = null where id = '30000000-0000-0000-0000-00000000000a'$$,
  'el propietario no puede quitar su límite de almacenamiento');
select test_helpers.assert_fails(
  $$update public.organizations set primary_admin_id = '00000000-0000-0000-0000-0000000000a3' where id = '30000000-0000-0000-0000-00000000000a'$$,
  'el propietario no asigna el administrador principal');
select test_helpers.assert_fails(
  $$update public.organizations set suspension_reason = 'x' where id = '30000000-0000-0000-0000-00000000000a'$$,
  'el propietario no altera datos de suspensión');
update public.organizations set name = 'Alfa Ficticia Renombrada' where id = '30000000-0000-0000-0000-00000000000a';
select test_helpers.assert((select name from public.organizations) = 'Alfa Ficticia Renombrada', 'el propietario sí edita sus datos generales');
select test_helpers.logout();

select test_helpers.login('00000000-0000-0000-0000-0000000000a1', 'aal2');
select test_helpers.assert_fails($$update public.organizations set max_users = 0 where id = '30000000-0000-0000-0000-00000000000a'$$, 'un límite de usuarios en cero es inválido');

-- Límite de usuarios (3: ya hay 2)
insert into public.memberships (organization_id, user_id, role_id)
select '30000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a6', id
from public.roles where organization_id = '30000000-0000-0000-0000-00000000000a' and key = 'viewer';
select test_helpers.assert_fails(
  $$insert into public.memberships (organization_id, user_id, role_id)
    select '30000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a5', id
    from public.roles where organization_id = '30000000-0000-0000-0000-00000000000a' and key = 'viewer'$$,
  'no se puede superar el límite de usuarios');
-- Beta no tiene límite y no se ve afectada.
insert into public.memberships (organization_id, user_id, role_id)
select '30000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a6', id
from public.roles where organization_id = '30000000-0000-0000-0000-00000000000b' and key = 'viewer';
select test_helpers.assert(true, 'la empresa sin límite agrega usuarios libremente');
-- Deshabilitar libera cupo.
update public.memberships set status = 'disabled'
where organization_id = '30000000-0000-0000-0000-00000000000a' and user_id = '00000000-0000-0000-0000-0000000000a6';
insert into public.memberships (organization_id, user_id, role_id)
select '30000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a5', id
from public.roles where organization_id = '30000000-0000-0000-0000-00000000000a' and key = 'viewer';
select test_helpers.assert(true, 'deshabilitar un usuario libera cupo');
select test_helpers.assert_fails(
  $$update public.memberships set status = 'active'
    where organization_id = '30000000-0000-0000-0000-00000000000a' and user_id = '00000000-0000-0000-0000-0000000000a6'$$,
  'reactivar un usuario también respeta el límite');
select test_helpers.logout();

-- Límite de almacenamiento (1 MB: ya hay 600 000 bytes) ----------------------------------
select test_helpers.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select test_helpers.assert_fails(
  $$insert into public.documents (organization_id, third_party_id, storage_path, file_name, mime_type, size_bytes)
    values ('30000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-00000000000a',
     '30000000-0000-0000-0000-00000000000a/40000000-0000-0000-0000-00000000000a/d2-otro.pdf', 'otro.pdf', 'application/pdf', 600000)$$,
  'no se puede superar el límite de almacenamiento');
insert into public.documents (organization_id, third_party_id, storage_path, file_name, mime_type, size_bytes)
values ('30000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-00000000000a',
 '30000000-0000-0000-0000-00000000000a/40000000-0000-0000-0000-00000000000a/d3-pequeno.pdf', 'pequeno.pdf', 'application/pdf', 400000);
select test_helpers.assert(true, 'un archivo que cabe en el límite se acepta');
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-0000000000a4', 'aal1');
insert into public.documents (organization_id, third_party_id, storage_path, file_name, mime_type, size_bytes)
values ('30000000-0000-0000-0000-00000000000b', '40000000-0000-0000-0000-00000000000b',
 '30000000-0000-0000-0000-00000000000b/40000000-0000-0000-0000-00000000000b/d2-grande.pdf', 'grande.pdf', 'application/pdf', 5000000);
select test_helpers.assert(true, 'el límite de una empresa no afecta a la otra');
select test_helpers.logout();

-- Administrador principal -------------------------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-0000000000a1', 'aal2');
update public.organizations set primary_admin_id = '00000000-0000-0000-0000-0000000000a2'
where id = '30000000-0000-0000-0000-00000000000a';
select test_helpers.assert(true, 'se asigna como administrador principal a un propietario');
select test_helpers.assert_fails(
  $$update public.organizations set primary_admin_id = '00000000-0000-0000-0000-0000000000a3' where id = '30000000-0000-0000-0000-00000000000a'$$,
  'un analista no puede ser administrador principal');
select test_helpers.assert_fails(
  $$update public.organizations set primary_admin_id = '00000000-0000-0000-0000-0000000000a4' where id = '30000000-0000-0000-0000-00000000000a'$$,
  'un usuario de otra empresa no puede ser administrador principal');
update public.organizations set primary_admin_id = '00000000-0000-0000-0000-0000000000a5'
where id = '30000000-0000-0000-0000-00000000000b';
update public.memberships set status = 'disabled'
where organization_id = '30000000-0000-0000-0000-00000000000b' and user_id = '00000000-0000-0000-0000-0000000000a5';
select test_helpers.assert(
  (select primary_admin_id from public.organizations where id = '30000000-0000-0000-0000-00000000000b') is null,
  'al deshabilitar al administrador principal se libera el cargo');
select test_helpers.assert(
  (select primary_admin_id from public.organizations where id = '30000000-0000-0000-0000-00000000000a') = '00000000-0000-0000-0000-0000000000a2',
  'el cargo de la otra empresa no cambia');

update public.organizations set max_users = 5 where id = '30000000-0000-0000-0000-00000000000a';

-- Suspensión: bloquea el acceso sin borrar registros ----------------------------------------------
update public.organizations set status = 'suspended', suspension_reason = 'Mora en el pago'
where id = '30000000-0000-0000-0000-00000000000a';
select test_helpers.assert(
  (select suspended_at is not null and suspension_reason = 'Mora en el pago' from public.organizations
   where id = '30000000-0000-0000-0000-00000000000a'),
  'la suspensión registra fecha y motivo');
select test_helpers.assert((public.platform_dashboard() ->> 'suspended_organizations')::int = 1, 'el panel cuenta la empresa suspendida');
select test_helpers.logout();

select test_helpers.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select test_helpers.assert((select count(*) from public.organizations) = 0, 'los usuarios de una empresa suspendida no la ven');
select test_helpers.assert((select count(*) from public.third_parties) = 0, 'los usuarios de una empresa suspendida no acceden a sus terceros');
select test_helpers.assert((select count(*) from public.documents) = 0, 'ni a sus documentos');
select test_helpers.assert(not public.can_access_document_path('30000000-0000-0000-0000-00000000000a/org/x.pdf', false), 'ni a su Storage');
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-0000000000a4', 'aal1');
select test_helpers.assert((select count(*) from public.third_parties) = 1, 'la otra empresa sigue operando con normalidad');
select test_helpers.logout();

-- Los registros se conservan.
select test_helpers.assert(
  (select count(*) from public.third_parties where organization_id = '30000000-0000-0000-0000-00000000000a') = 1
  and (select count(*) from public.documents where organization_id = '30000000-0000-0000-0000-00000000000a') = 2
  and (select count(*) from public.memberships where organization_id = '30000000-0000-0000-0000-00000000000a') = 4,
  'la suspensión no elimina registros');

select test_helpers.login('00000000-0000-0000-0000-0000000000a1', 'aal2');
update public.organizations set status = 'active' where id = '30000000-0000-0000-0000-00000000000a';
select test_helpers.assert(
  (select suspended_at is null and suspension_reason is null from public.organizations where id = '30000000-0000-0000-0000-00000000000a'),
  'al reactivar se limpian fecha y motivo');
select test_helpers.logout();
select test_helpers.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select test_helpers.assert((select count(*) from public.third_parties) = 1, 'al reactivar la empresa recupera el acceso');
select test_helpers.logout();

-- Auditoría de operaciones de administración --------------------------------------------------
select test_helpers.login('00000000-0000-0000-0000-0000000000a1', 'aal2');
select test_helpers.assert(
  exists (select 1 from public.audit_logs where action = 'organizations.update'
          and metadata -> 'changes' -> 'status' ->> 'new' = 'suspended'),
  'la suspensión queda en la auditoría');
select test_helpers.assert(
  exists (select 1 from public.audit_logs where action = 'organizations.update'
          and metadata -> 'changes' -> 'max_users' ->> 'new' = '5'),
  'los cambios de límites quedan en la auditoría');
select test_helpers.logout();

rollback;
\echo Todas las pruebas del superadministrador pasaron.
