-- =============================================================================
-- Administración de módulos (v0.5.0): catálogo, activación por empresa,
-- dependencias, disponibilidad, conservación de datos y auditoría.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('90000000-0000-0000-0000-00000000000a', 'super@m.local'),
  ('90000000-0000-0000-0000-0000000000a1', 'admin.alfa@m.local'),
  ('90000000-0000-0000-0000-0000000000b1', 'admin.beta@m.local'),
  ('90000000-0000-0000-0000-0000000000d1', 'externo@m.local');
insert into public.platform_admins (user_id) values ('90000000-0000-0000-0000-00000000000a');
insert into auth.mfa_factors (user_id, status) values ('90000000-0000-0000-0000-00000000000a', 'verified');

select test_helpers.login('90000000-0000-0000-0000-00000000000a', 'aal2');
insert into public.organizations (id, name, slug) values
  ('a0000000-0000-0000-0000-00000000000a', 'Alfa', 'alfa'),
  ('a0000000-0000-0000-0000-00000000000b', 'Beta', 'beta');
insert into public.memberships (organization_id, user_id, role_id)
select o, u, r.id from (values
  ('a0000000-0000-0000-0000-00000000000a'::uuid, '90000000-0000-0000-0000-0000000000a1'::uuid),
  ('a0000000-0000-0000-0000-00000000000b'::uuid, '90000000-0000-0000-0000-0000000000b1'::uuid)) v(o, u)
join public.roles r on r.organization_id = v.o and r.key = 'admin';
select test_helpers.logout();

-- 1. Catálogo -------------------------------------------------------------------------------
select test_helpers.assert(
  (select count(*) from public.modules where key in ('core','third_party_dd','questionnaires','reports')) = 4,
  'el catálogo contiene los módulos declarados');
select test_helpers.assert(
  (select availability from public.modules where key = 'third_party_dd') = 'available'
  and (select availability from public.modules where key = 'questionnaires') = 'in_development',
  'la disponibilidad distingue módulos implementados de los que están en desarrollo');
select test_helpers.assert(
  not exists (select 1 from public.modules m, unnest(m.permissions) p where not exists (select 1 from public.permissions c where c.key = p)),
  'los permisos asociados existen en el catálogo de permisos');
select test_helpers.assert(
  not exists (select 1 from public.modules m, unnest(m.dependencies) d where not exists (select 1 from public.modules x where x.key = d)),
  'las dependencias existen en el catálogo');
select test_helpers.assert_fails(
  $$update public.modules set permissions = array['inventado.permiso'] where key = 'reports'$$,
  'un módulo no puede referenciar permisos inexistentes');
select test_helpers.assert_fails(
  $$update public.modules set dependencies = array['no_existe'] where key = 'reports'$$,
  'un módulo no puede depender de uno inexistente');
select test_helpers.assert_fails(
  $$update public.modules set availability = 'in_development' where key = 'core'$$,
  'el núcleo siempre está disponible');
select test_helpers.assert_fails(
  $$update public.modules set dependencies = array['reports'] where key = 'reports'$$,
  'un módulo no depende de sí mismo');

-- 2. Activación por empresa (solo el superadministrador) ---------------------------------------
select test_helpers.login('90000000-0000-0000-0000-0000000000a1');
select test_helpers.assert(public.org_enabled_modules('a0000000-0000-0000-0000-00000000000a') = array['core'],
  'una empresa nueva solo tiene el núcleo');
with u as (update public.organization_modules set enabled = true where module_key = 'third_party_dd' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'el administrador de la empresa no activa módulos');
select test_helpers.assert_fails(
  $$insert into public.organization_modules (organization_id, module_key, enabled) values ('a0000000-0000-0000-0000-00000000000a', 'third_party_dd', true)$$,
  'tampoco los inserta');
select test_helpers.logout();

select test_helpers.login('90000000-0000-0000-0000-00000000000a', 'aal2');
insert into public.organization_modules (organization_id, module_key, enabled)
values ('a0000000-0000-0000-0000-00000000000a', 'third_party_dd', true);
select test_helpers.assert(true, 'el superadministrador activa un módulo disponible para una empresa');
select test_helpers.assert_fails(
  $$insert into public.organization_modules (organization_id, module_key, enabled) values ('a0000000-0000-0000-0000-00000000000a', 'questionnaires', true)$$,
  'un módulo en desarrollo no puede activarse');
select test_helpers.assert_fails(
  $$insert into public.organization_modules (organization_id, module_key, enabled) values ('a0000000-0000-0000-0000-00000000000b', 'reports', true)$$,
  'tampoco con dependencias sin activar (reports)');
select test_helpers.assert_fails(
  $$update public.organization_modules set enabled = false where module_key = 'core'$$,
  'el núcleo no se desactiva');
select test_helpers.assert(
  (select enabled from public.organization_modules where organization_id = 'a0000000-0000-0000-0000-00000000000b' and module_key = 'third_party_dd') is null,
  'activar en Alfa no activa nada en Beta');
select test_helpers.logout();

-- 3. Dependencias (con un módulo temporalmente disponible; la transacción se revierte) -----------
update public.modules set availability = 'available' where key = 'questionnaires';
select test_helpers.login('90000000-0000-0000-0000-00000000000a', 'aal2');
select test_helpers.assert_fails(
  $$insert into public.organization_modules (organization_id, module_key, enabled) values ('a0000000-0000-0000-0000-00000000000b', 'questionnaires', true)$$,
  'no se activa un módulo si su dependencia no está activa en esa empresa');
insert into public.organization_modules (organization_id, module_key, enabled)
values ('a0000000-0000-0000-0000-00000000000a', 'questionnaires', true);
select test_helpers.assert(true, 'se activa cuando su dependencia está activa');
select test_helpers.assert_fails(
  $$update public.organization_modules set enabled = false where organization_id = 'a0000000-0000-0000-0000-00000000000a' and module_key = 'third_party_dd'$$,
  'no se desactiva un módulo del que otro activo depende');
select test_helpers.assert_fails(
  $$delete from public.organization_modules where organization_id = 'a0000000-0000-0000-0000-00000000000a' and module_key = 'third_party_dd'$$,
  'ni se elimina su activación');
update public.organization_modules set enabled = false
 where organization_id = 'a0000000-0000-0000-0000-00000000000a' and module_key = 'questionnaires';
select test_helpers.assert(true, 'al desactivar el dependiente ya se puede desactivar la base');
select test_helpers.logout();
update public.modules set availability = 'in_development' where key = 'questionnaires';

-- 4. Datos históricos: desactivar NO borra, pero retira el acceso -------------------------------
insert into public.third_parties (id, organization_id, name) values
  ('b0000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-00000000000a', 'Proveedor Alfa');
insert into public.documents (organization_id, third_party_id, storage_path, file_name, mime_type, size_bytes)
values ('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-00000000000a/b0000000-0000-0000-0000-0000000000a1/x-doc.pdf', 'doc.pdf', 'application/pdf', 10);

select test_helpers.login('90000000-0000-0000-0000-0000000000a1');
select test_helpers.assert((select count(*) from public.third_parties) = 1 and (select count(*) from public.documents) = 1,
  'con el módulo activo la empresa ve sus terceros y documentos');
select test_helpers.assert(public.can_access_document_path('a0000000-0000-0000-0000-00000000000a/org/x.pdf', false),
  'y accede a su carpeta de Storage');
select test_helpers.assert(public.org_enabled_modules('a0000000-0000-0000-0000-00000000000a') @> array['third_party_dd'],
  'el servidor recibe el módulo como activo');
select test_helpers.logout();

select test_helpers.login('90000000-0000-0000-0000-00000000000a', 'aal2');
update public.organization_modules set enabled = false
 where organization_id = 'a0000000-0000-0000-0000-00000000000a' and module_key = 'third_party_dd';
select test_helpers.logout();

select test_helpers.assert((select count(*) from public.third_parties) = 1 and (select count(*) from public.documents) = 1,
  'desactivar el módulo no elimina terceros ni documentos (datos históricos intactos)');
select test_helpers.login('90000000-0000-0000-0000-0000000000a1');
select test_helpers.assert((select count(*) from public.third_parties) = 0, 'con el módulo desactivado no se leen terceros');
select test_helpers.assert((select count(*) from public.documents) = 0, 'ni documentos');
select test_helpers.assert_fails(
  $$insert into public.third_parties (organization_id, name) values ('a0000000-0000-0000-0000-00000000000a', 'Nuevo')$$,
  'ni se crean terceros (operación no autorizada en base de datos)');
select test_helpers.assert(not public.can_access_document_path('a0000000-0000-0000-0000-00000000000a/org/x.pdf', false),
  'ni se accede a Storage');
select test_helpers.assert(public.org_enabled_modules('a0000000-0000-0000-0000-00000000000a') = array['core'],
  'el menú solo recibe el núcleo');
select test_helpers.assert(public.has_org_permission('a0000000-0000-0000-0000-00000000000a', 'third_parties.view'),
  'el permiso sigue existiendo: el módulo es una condición independiente del rol');
select test_helpers.logout();

select test_helpers.login('90000000-0000-0000-0000-00000000000a', 'aal2');
update public.organization_modules set enabled = true
 where organization_id = 'a0000000-0000-0000-0000-00000000000a' and module_key = 'third_party_dd';
select test_helpers.logout();
select test_helpers.login('90000000-0000-0000-0000-0000000000a1');
select test_helpers.assert((select count(*) from public.third_parties) = 1 and (select count(*) from public.documents) = 1,
  'al reactivar el módulo la empresa recupera sus datos históricos');
select test_helpers.logout();

-- 5. Beta nunca tuvo el módulo: aislamiento por empresa -----------------------------------------
insert into public.third_parties (id, organization_id, name) values
  ('b0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-00000000000b', 'Proveedor Beta');
select test_helpers.login('90000000-0000-0000-0000-0000000000b1');
select test_helpers.assert((select count(*) from public.third_parties) = 0,
  'Beta, sin el módulo, no ve terceros aunque su rol tenga el permiso');
select test_helpers.assert(public.org_enabled_modules('a0000000-0000-0000-0000-00000000000a') = '{}'::text[],
  'Beta no ve los módulos de Alfa');
select test_helpers.logout();

-- 6. Disponibilidad global y entornos de desarrollo ---------------------------------------------
update public.modules set availability = 'disabled' where key = 'third_party_dd';
select test_helpers.login('90000000-0000-0000-0000-0000000000a1');
select test_helpers.assert((select count(*) from public.third_parties) = 0,
  'un módulo deshabilitado en la plataforma deja de funcionar aunque la empresa lo tenga activo');
select test_helpers.logout();
select test_helpers.login('90000000-0000-0000-0000-00000000000a', 'aal2');
select test_helpers.assert_fails(
  $$insert into public.organization_modules (organization_id, module_key, enabled) values ('a0000000-0000-0000-0000-00000000000b', 'third_party_dd', true)$$,
  'y no puede activarse en otras empresas');
select test_helpers.logout();
update public.modules set availability = 'available' where key = 'third_party_dd';

update public.platform_settings set value = 'true'::jsonb where key = 'allow_in_development_modules';
select test_helpers.assert(public.module_is_usable('reports'),
  'solo si el entorno lo permite (desarrollo) un módulo en desarrollo es utilizable');
update public.platform_settings set value = 'false'::jsonb where key = 'allow_in_development_modules';
select test_helpers.assert(not public.module_is_usable('reports'), 'en producción (por defecto) no lo es');
select test_helpers.login('90000000-0000-0000-0000-0000000000a1');
select test_helpers.assert_fails($$select * from public.platform_settings$$, 'los ajustes de plataforma no se leen desde la API');
select test_helpers.logout();

-- 7. Auditoría de activación -------------------------------------------------------------------------
select test_helpers.login('90000000-0000-0000-0000-0000000000a1');
select test_helpers.assert(
  (select count(*) from public.audit_logs where action = 'modules.activated' and organization_id = 'a0000000-0000-0000-0000-00000000000a') >= 2,
  'las activaciones quedan auditadas y la empresa las ve');
select test_helpers.assert(
  exists (select 1 from public.audit_logs where action = 'modules.deactivated' and metadata ->> 'module' = 'third_party_dd'),
  'las desactivaciones quedan auditadas');
select test_helpers.assert(
  exists (select 1 from public.audit_logs where action = 'modules.activated' and actor_id = '90000000-0000-0000-0000-00000000000a'),
  'con el superadministrador como autor');
select test_helpers.logout();
select test_helpers.login('90000000-0000-0000-0000-0000000000b1');
select test_helpers.assert((select count(*) from public.audit_logs where action like 'modules.%' and metadata ->> 'module' = 'third_party_dd') = 0,
  'Beta no ve las activaciones de Alfa');
select test_helpers.logout();
select test_helpers.login('90000000-0000-0000-0000-00000000000a', 'aal2');
select test_helpers.assert(exists (select 1 from public.audit_logs where action = 'modules.activated'),
  'el superadministrador ve la auditoría de activación');
select test_helpers.logout();

rollback;
do $$ begin raise notice 'Todas las pruebas de módulos pasaron.'; end $$;
