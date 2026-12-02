-- =============================================================================
-- Portal empresarial v0.4.0: RBAC granular, anti-escalada, estructura
-- organizacional y aislamiento entre dos empresas ficticias (Alfa y Beta),
-- incluida la manipulación de identificadores (IDs de otra empresa).
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('40000000-0000-0000-0000-00000000000a', 'super@t.local'),
  ('40000000-0000-0000-0000-0000000000a1', 'admin.alfa@t.local'),
  ('40000000-0000-0000-0000-0000000000a2', 'oficial.alfa@t.local'),
  ('40000000-0000-0000-0000-0000000000a3', 'analista.alfa@t.local'),
  ('40000000-0000-0000-0000-0000000000a4', 'aprobador.alfa@t.local'),
  ('40000000-0000-0000-0000-0000000000a5', 'solicitante.alfa@t.local'),
  ('40000000-0000-0000-0000-0000000000a6', 'auditor.alfa@t.local'),
  ('40000000-0000-0000-0000-0000000000a7', 'gestor.alfa@t.local'),
  ('40000000-0000-0000-0000-0000000000b1', 'admin.beta@t.local'),
  ('40000000-0000-0000-0000-0000000000c1', 'multi@t.local');

insert into public.platform_admins (user_id) values ('40000000-0000-0000-0000-00000000000a');
insert into auth.mfa_factors (user_id, status) values ('40000000-0000-0000-0000-00000000000a', 'verified');

select test_helpers.login('40000000-0000-0000-0000-00000000000a', 'aal2');
insert into public.organizations (id, name, slug) values
  ('50000000-0000-0000-0000-00000000000a', 'Alfa', 'alfa'),
  ('50000000-0000-0000-0000-00000000000b', 'Beta', 'beta');

-- helper: membresía por clave de rol
create or replace function pg_temp.member(org uuid, usr uuid, rkey text) returns void language sql as $$
  insert into public.memberships (organization_id, user_id, role_id)
  select org, usr, id from public.roles where organization_id = org and key = rkey;
$$;
select pg_temp.member('50000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1','admin');
select pg_temp.member('50000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a2','compliance_officer');
select pg_temp.member('50000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a3','analyst');
select pg_temp.member('50000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a4','approver');
select pg_temp.member('50000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a5','requester');
select pg_temp.member('50000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a6','viewer');
select pg_temp.member('50000000-0000-0000-0000-00000000000b','40000000-0000-0000-0000-0000000000b1','admin');
select pg_temp.member('50000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000c1','viewer');
select pg_temp.member('50000000-0000-0000-0000-00000000000b','40000000-0000-0000-0000-0000000000c1','analyst');
select test_helpers.logout();
-- Módulo de debida diligencia contratado para las empresas de la prueba (el superadministrador lo activa en la aplicación).
insert into public.organization_modules (organization_id, module_key, enabled)
select id, 'third_party_dd', true from public.organizations
on conflict (organization_id, module_key) do update set enabled = true;

-- Un rol personalizado "gestor" con permisos acotados (lo crea el sistema).
insert into public.roles (id, organization_id, key, name, permissions) values
  ('60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-00000000000a', 'gestor', 'Gestor de usuarios',
   array['organization.view','members.view','members.create','members.edit','members.admin','roles.view','roles.create','roles.edit','roles.delete','third_parties.view']);
insert into public.memberships (organization_id, user_id, role_id) values
  ('50000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a7','60000000-0000-0000-0000-000000000001');

-- 1. Roles iniciales y catálogo ----------------------------------------------------------
select test_helpers.assert(
  (select array_agg(key order by key) from public.roles where organization_id = '50000000-0000-0000-0000-00000000000a' and is_system)
  = array['admin','analyst','approver','compliance_officer','owner','requester','viewer'],
  'cada empresa recibe los roles de sistema iniciales');
select test_helpers.assert(
  (select count(distinct action) from public.permissions where assignable) = 8,
  'el catálogo cubre las 8 acciones: ver, crear, editar, eliminar, evaluar, aprobar, exportar, administrar');
select test_helpers.assert(
  not exists (select 1 from public.roles r, unnest(r.permissions) p where p = 'platform.admin'),
  'ningún rol de sistema contiene permisos de plataforma');
select test_helpers.assert(
  (select permissions @> array['third_parties.approve'] and not permissions @> array['third_parties.create']
   from public.roles where organization_id = '50000000-0000-0000-0000-00000000000a' and key = 'approver'),
  'el aprobador aprueba pero no crea');

-- 2. Roles personalizados sin permisos de superadministrador ---------------------------------
select test_helpers.login('40000000-0000-0000-0000-0000000000a1');
select test_helpers.assert_fails(
  $$insert into public.roles (organization_id, key, name, permissions) values ('50000000-0000-0000-0000-00000000000a','x1','X1', array['platform.admin'])$$,
  'un administrador de empresa no puede crear un rol con permiso de plataforma');
select test_helpers.assert_fails(
  $$insert into public.roles (organization_id, key, name, permissions, is_system) values ('50000000-0000-0000-0000-00000000000a','x2','X2', array['third_parties.view'], true)$$,
  'no se crean roles de sistema desde la aplicación');
insert into public.roles (id, organization_id, key, name, permissions) values
  ('60000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-00000000000a', 'custom_prov', 'Revisor proveedores',
   array['third_parties.view','third_parties.evaluate','documents.view']);
select test_helpers.assert(true, 'el administrador crea un rol personalizado');
select test_helpers.assert_fails(
  $$update public.roles set permissions = array['platform.admin'] where id = '60000000-0000-0000-0000-000000000002'$$,
  'tampoco puede añadir un permiso de plataforma después');
select test_helpers.logout();

-- 3. Anti-escalada del gestor (tiene roles.* pero no auditoría ni aprobación) -------------------
select test_helpers.login('40000000-0000-0000-0000-0000000000a7');
select test_helpers.assert_fails(
  $$insert into public.roles (organization_id, key, name, permissions) values ('50000000-0000-0000-0000-00000000000a','esc1','Esc', array['audit.export'])$$,
  'no puede crear un rol con permisos que no posee');
insert into public.roles (id, organization_id, key, name, permissions) values
  ('60000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-00000000000a', 'custom_ok', 'Lector de terceros', array['third_parties.view']);
select test_helpers.assert_fails(
  $$update public.roles set permissions = array['third_parties.view','third_parties.approve'] where id = '60000000-0000-0000-0000-000000000003'$$,
  'no puede ampliar un rol con permisos ajenos');
select test_helpers.assert_fails(
  $$update public.roles set permissions = '{}' where id = '60000000-0000-0000-0000-000000000002'$$,
  'no puede modificar un rol con permisos que no posee');
select test_helpers.assert_fails(
  $$delete from public.roles where id = '60000000-0000-0000-0000-000000000002'$$,
  'no puede eliminar un rol con permisos que no posee');
select test_helpers.assert_fails(
  $$update public.memberships set role_id = (select id from public.roles where organization_id = '50000000-0000-0000-0000-00000000000a' and key = 'admin')
    where user_id = '40000000-0000-0000-0000-0000000000a5'$$,
  'no puede asignar un rol superior al suyo');
update public.memberships set role_id = '60000000-0000-0000-0000-000000000003'
  where user_id = '40000000-0000-0000-0000-0000000000a5';
select test_helpers.assert(true, 'sí puede asignar un rol dentro de sus permisos');
select test_helpers.assert_fails(
  $$update public.memberships set role_id = '60000000-0000-0000-0000-000000000003' where user_id = '40000000-0000-0000-0000-0000000000a7'$$,
  'nadie modifica su propia membresía');
select test_helpers.logout();

-- 4. Estructura organizacional ----------------------------------------------------------------
select test_helpers.login('40000000-0000-0000-0000-0000000000a1');
insert into public.business_units (id, organization_id, name, code) values
  ('70000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-00000000000a', 'Retail', 'RET'),
  ('70000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-00000000000a', 'Mayorista', 'MAY');
insert into public.areas (id, organization_id, kind, name, business_unit_id) values
  ('71000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-00000000000a', 'area', 'Finanzas', '70000000-0000-0000-0000-000000000001');
insert into public.areas (id, organization_id, kind, name, parent_id) values
  ('71000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-00000000000a', 'department', 'Tesorería', '71000000-0000-0000-0000-000000000001');
select test_helpers.assert(true, 'el administrador crea unidades, áreas y departamentos');
select test_helpers.assert_fails(
  $$insert into public.business_units (organization_id, name) values ('50000000-0000-0000-0000-00000000000a', ' retail ')$$,
  'el nombre de la unidad es único por empresa (sin importar mayúsculas)');
select test_helpers.assert_fails(
  $$insert into public.areas (organization_id, kind, name, parent_id) values ('50000000-0000-0000-0000-00000000000a','area','Sub','71000000-0000-0000-0000-000000000001')$$,
  'un área no puede tener padre');
select test_helpers.assert_fails(
  $$insert into public.areas (organization_id, kind, name, parent_id) values ('50000000-0000-0000-0000-00000000000a','department','Nivel3','71000000-0000-0000-0000-000000000002')$$,
  'un departamento solo cuelga de un área');
select test_helpers.assert_fails(
  $$update public.areas set kind = 'department' where id = '71000000-0000-0000-0000-000000000001'$$,
  'un área con departamentos no cambia de tipo');
insert into public.membership_business_units (organization_id, membership_id, business_unit_id)
select '50000000-0000-0000-0000-00000000000a', m.id, '70000000-0000-0000-0000-000000000001'
from public.memberships m where m.user_id = '40000000-0000-0000-0000-0000000000a3';
select test_helpers.assert(true, 'asocia un usuario a una unidad de negocio');
select test_helpers.assert_fails(
  $$insert into public.membership_business_units (organization_id, membership_id, business_unit_id)
    select '50000000-0000-0000-0000-00000000000a', m.id, '70000000-0000-0000-0000-000000000001'
    from public.memberships m where m.user_id = '40000000-0000-0000-0000-0000000000a3'$$,
  'no se duplica la asociación');
select test_helpers.logout();

-- Empresa Beta con su propia estructura (la crea su administrador).
select test_helpers.login('40000000-0000-0000-0000-0000000000b1');
insert into public.business_units (id, organization_id, name) values
  ('70000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-00000000000b', 'Retail');
insert into public.areas (id, organization_id, kind, name) values
  ('71000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-00000000000b', 'area', 'Legal');
insert into public.third_parties (id, organization_id, name) values
  ('20000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-00000000000b', 'Proveedor Beta');
select test_helpers.assert(true, 'Beta puede usar el mismo nombre de unidad que Alfa (aislados)');
select test_helpers.logout();

select set_config('test.beta_viewer', (select id::text from public.roles where organization_id = '50000000-0000-0000-0000-00000000000b' and key = 'viewer'), false);

-- 5. Aislamiento entre empresas, incluso manipulando identificadores --------------------------------
select test_helpers.login('40000000-0000-0000-0000-0000000000a1');
select test_helpers.assert((select count(*) from public.business_units where organization_id = '50000000-0000-0000-0000-00000000000b') = 0,
  'Alfa no lista las unidades de Beta');
select test_helpers.assert((select count(*) from public.business_units where id = '70000000-0000-0000-0000-0000000000b1') = 0,
  'Alfa no lee una unidad de Beta ni conociendo su ID');
select test_helpers.assert((select count(*) from public.areas where id = '71000000-0000-0000-0000-0000000000b1') = 0,
  'Alfa no lee áreas de Beta por ID');
select test_helpers.assert((select count(*) from public.roles where organization_id = '50000000-0000-0000-0000-00000000000b') = 0,
  'Alfa no ve los roles de Beta');
select test_helpers.assert((select count(*) from public.memberships where organization_id = '50000000-0000-0000-0000-00000000000b') = 0,
  'Alfa no ve las membresías de Beta');
select test_helpers.assert((select count(*) from public.third_parties where id = '20000000-0000-0000-0000-0000000000b1') = 0,
  'Alfa no ve terceros de Beta por ID');
select test_helpers.assert((select count(*) from public.organizations where id = '50000000-0000-0000-0000-00000000000b') = 0,
  'Alfa no ve la organización Beta');
select test_helpers.assert((select count(*) from public.profiles where id = '40000000-0000-0000-0000-0000000000b1') = 0,
  'Alfa no ve perfiles exclusivos de Beta');
select test_helpers.assert(
  public.my_org_permissions('50000000-0000-0000-0000-00000000000b') = '{}'::text[],
  'los permisos de Alfa sobre Beta son vacíos');
select test_helpers.assert(not public.has_org_permission('50000000-0000-0000-0000-00000000000b', 'organization.view'),
  'has_org_permission(Beta) es falso para el administrador de Alfa');
-- Escrituras con IDs de Beta
with u as (update public.business_units set name = 'Hackeada' where id = '70000000-0000-0000-0000-0000000000b1' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'update por ID de otra empresa no afecta filas');
with d as (delete from public.areas where id = '71000000-0000-0000-0000-0000000000b1' returning 1)
select test_helpers.assert((select count(*) from d) = 0, 'delete por ID de otra empresa no afecta filas');
select test_helpers.assert_fails(
  $$insert into public.business_units (organization_id, name) values ('50000000-0000-0000-0000-00000000000b', 'Intruso')$$,
  'no se insertan unidades en Beta');
select test_helpers.assert_fails(
  $$insert into public.areas (organization_id, kind, name, business_unit_id) values ('50000000-0000-0000-0000-00000000000a','area','Cruzada','70000000-0000-0000-0000-0000000000b1')$$,
  'un área de Alfa no se vincula a una unidad de Beta');
select test_helpers.assert_fails(
  $$insert into public.areas (organization_id, kind, name, parent_id) values ('50000000-0000-0000-0000-00000000000a','department','Cruzado','71000000-0000-0000-0000-0000000000b1')$$,
  'un departamento de Alfa no cuelga de un área de Beta');
select test_helpers.assert_fails(
  $$insert into public.membership_business_units (organization_id, membership_id, business_unit_id)
    select '50000000-0000-0000-0000-00000000000a', m.id, '70000000-0000-0000-0000-0000000000b1'
    from public.memberships m where m.user_id = '40000000-0000-0000-0000-0000000000a2'$$,
  'no se asocia un usuario de Alfa a una unidad de Beta');
select test_helpers.assert_fails(
  $$insert into public.membership_business_units (organization_id, membership_id, business_unit_id)
    select '50000000-0000-0000-0000-00000000000b', m.id, '70000000-0000-0000-0000-0000000000b1'
    from public.memberships m where m.user_id = '40000000-0000-0000-0000-0000000000a2'$$,
  'ni declarando la empresa Beta para una membresía de Alfa');
select test_helpers.assert_fails(
  $$insert into public.memberships (organization_id, user_id, role_id)
    values ('50000000-0000-0000-0000-00000000000a', '40000000-0000-0000-0000-0000000000b1', current_setting('test.beta_viewer')::uuid)$$,
  'un rol de Beta no se asigna en una membresía de Alfa');
select test_helpers.assert_fails(
  $$update public.memberships set role_id = current_setting('test.beta_viewer')::uuid
    where user_id = '40000000-0000-0000-0000-0000000000a3'$$,
  'cambiar el rol con un ID de rol de Beta falla');
select test_helpers.assert_fails(
  $$update public.organizations set logo_path = '50000000-0000-0000-0000-00000000000b/logo.png' where id = '50000000-0000-0000-0000-00000000000a'$$,
  'el logo debe estar en la carpeta de la propia empresa');
select test_helpers.assert_fails(
  $$insert into storage.objects (bucket_id, name) values ('org-logos', '50000000-0000-0000-0000-00000000000b/logo.png')$$,
  'Storage: no se sube un logo a la carpeta de Beta');
insert into storage.objects (bucket_id, name) values ('org-logos', '50000000-0000-0000-0000-00000000000a/logo.png');
select test_helpers.assert(true, 'Storage: sí se sube el logo propio');
update public.organizations set logo_path = '50000000-0000-0000-0000-00000000000a/logo.png', tax_id_type = 'RUC', tax_id = '20123456789', legal_name = 'Alfa S.A.C.'
  where id = '50000000-0000-0000-0000-00000000000a';
select test_helpers.assert_fails(
  $$update public.organization_settings set timezone = 'Mars/Olympus' where organization_id = '50000000-0000-0000-0000-00000000000a'$$,
  'la zona horaria debe existir');
update public.organization_settings set timezone = 'America/Lima', currency = 'PEN' where organization_id = '50000000-0000-0000-0000-00000000000a';
select test_helpers.assert_fails(
  $$update public.organizations set status = 'suspended' where id = '50000000-0000-0000-0000-00000000000a'$$,
  'un administrador de empresa no cambia el estado de su empresa');
select test_helpers.logout();

select test_helpers.login('40000000-0000-0000-0000-0000000000b1');
select test_helpers.assert((select count(*) from public.business_units) = 1, 'Beta solo ve su unidad');
select test_helpers.assert((select name from public.business_units) = 'Retail', 'y no fue alterada por Alfa');
select test_helpers.assert((select count(*) from storage.objects where bucket_id = 'org-logos') = 0, 'Storage: Beta no ve el logo de Alfa');
select test_helpers.logout();

-- 6. Permisos granulares por rol --------------------------------------------------------------
select test_helpers.login('40000000-0000-0000-0000-0000000000a6'); -- auditor
select test_helpers.assert((select count(*) from public.business_units) = 2, 'el auditor ve la estructura');
select test_helpers.assert_fails(
  $$insert into public.business_units (organization_id, name) values ('50000000-0000-0000-0000-00000000000a', 'Nueva')$$,
  'el auditor no crea unidades');
select test_helpers.assert((select count(*) from public.audit_logs where organization_id = '50000000-0000-0000-0000-00000000000a') > 0,
  'el auditor consulta la auditoría');
select test_helpers.assert_fails(
  $$insert into public.third_parties (organization_id, name) values ('50000000-0000-0000-0000-00000000000a', 'No')$$,
  'el auditor no crea terceros');
select test_helpers.logout();

select test_helpers.login('40000000-0000-0000-0000-0000000000a5'); -- solicitante (ahora rol "Lector de terceros")
select test_helpers.assert((select count(*) from public.business_units) = 0, 'sin org_structure.view no ve la estructura');
select test_helpers.assert((select count(*) from public.audit_logs) = 0, 'sin audit.view no ve auditoría');
select test_helpers.logout();

-- 7. Flujo de terceros: crear, evaluar y aprobar son permisos distintos --------------------------
select pg_temp.member('50000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000c1','viewer') where false;
select test_helpers.login('40000000-0000-0000-0000-0000000000a1');
update public.memberships set role_id = (select id from public.roles where organization_id = '50000000-0000-0000-0000-00000000000a' and key = 'requester')
  where user_id = '40000000-0000-0000-0000-0000000000a5';
select test_helpers.logout();

select test_helpers.login('40000000-0000-0000-0000-0000000000a5');
insert into public.third_parties (id, organization_id, name) values ('20000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-00000000000a', 'Proveedor Alfa');
select test_helpers.assert(true, 'el solicitante registra un tercero (borrador)');
select test_helpers.assert_fails(
  $$insert into public.third_parties (organization_id, name, status) values ('50000000-0000-0000-0000-00000000000a', 'Directo', 'approved')$$,
  'no se crea un tercero ya aprobado');
select test_helpers.assert((select count(*) from public.third_parties) = 1, 'el solicitante ve solo los terceros de su empresa');
with u as (update public.third_parties set name = 'Editado' where id = '20000000-0000-0000-0000-0000000000a1' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'el solicitante no puede editar (sin permiso)');
select test_helpers.logout();

select test_helpers.login('40000000-0000-0000-0000-0000000000a3'); -- analista
update public.third_parties set risk_level = 'high', status = 'in_review' where id = '20000000-0000-0000-0000-0000000000a1';
select test_helpers.assert(true, 'el analista evalúa y envía a revisión');
select test_helpers.assert_fails(
  $$update public.third_parties set status = 'approved' where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'el analista no aprueba');
select test_helpers.logout();

select test_helpers.login('40000000-0000-0000-0000-0000000000a4'); -- aprobador
update public.third_parties set status = 'approved' where id = '20000000-0000-0000-0000-0000000000a1';
select test_helpers.assert(true, 'el aprobador aprueba');
select test_helpers.assert_fails(
  $$update public.third_parties set name = 'Cambio de datos' where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'el aprobador no edita datos del tercero');
select test_helpers.assert_fails(
  $$update public.third_parties set risk_level = 'low' where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'el aprobador no cambia el riesgo');
select test_helpers.logout();

-- 8. Usuario en varias empresas (selector de organización) --------------------------------------
select test_helpers.login('40000000-0000-0000-0000-0000000000c1');
select test_helpers.assert((select count(*) from public.organizations) = 2, 'el usuario multiempresa ve ambas empresas');
select test_helpers.assert(
  public.my_org_permissions('50000000-0000-0000-0000-00000000000a') @> array['audit.view']
  and not public.my_org_permissions('50000000-0000-0000-0000-00000000000b') @> array['audit.view'],
  'sus permisos dependen de la empresa activa (consulta en Alfa, analista en Beta)');
select test_helpers.assert((select count(*) from public.third_parties where organization_id = '50000000-0000-0000-0000-00000000000b') = 1,
  've terceros de Beta con su rol de Beta');
select test_helpers.assert_fails(
  $$insert into public.third_parties (organization_id, name) values ('50000000-0000-0000-0000-00000000000a', 'No en Alfa')$$,
  'pero no puede crear en Alfa con su rol de Alfa');
select test_helpers.assert((select count(*) from public.business_units where organization_id = '50000000-0000-0000-0000-00000000000b') = 1,
  've la estructura de Beta (rol analista) y...');
select test_helpers.logout();

-- 9. Cuentas desactivadas y gestión de usuarios --------------------------------------------------
select test_helpers.login('40000000-0000-0000-0000-0000000000a7'); -- gestor: members.admin
update public.memberships set status = 'disabled' where user_id = '40000000-0000-0000-0000-0000000000a6';
select test_helpers.assert(true, 'el gestor desactiva una cuenta');
select test_helpers.logout();
select test_helpers.login('40000000-0000-0000-0000-0000000000a6');
select test_helpers.assert((select count(*) from public.business_units) = 0 and (select count(*) from public.organizations) = 0,
  'una cuenta desactivada pierde el acceso a la empresa');
select test_helpers.logout();

-- Sin members.admin no se cambia rol ni estado (solo editar).
insert into public.roles (id, organization_id, key, name, permissions) values
  ('60000000-0000-0000-0000-000000000004', '50000000-0000-0000-0000-00000000000a', 'custom_editor', 'Editor de usuarios',
   array['members.view','members.edit','org_structure.view']);
update public.memberships set role_id = '60000000-0000-0000-0000-000000000004'
  where user_id = '40000000-0000-0000-0000-0000000000a5';
select test_helpers.login('40000000-0000-0000-0000-0000000000a5');
select test_helpers.assert_fails(
  $$update public.memberships set status = 'disabled' where user_id = '40000000-0000-0000-0000-0000000000a3'$$,
  'sin members.admin no se desactivan cuentas');
select test_helpers.assert_fails(
  $$update public.memberships set role_id = '60000000-0000-0000-0000-000000000003' where user_id = '40000000-0000-0000-0000-0000000000a3'$$,
  'sin members.admin no se cambian roles');
insert into public.membership_business_units (organization_id, membership_id, business_unit_id)
select '50000000-0000-0000-0000-00000000000a', m.id, '70000000-0000-0000-0000-000000000002'
from public.memberships m where m.user_id = '40000000-0000-0000-0000-0000000000a2';
select test_helpers.assert(true, 'con members.edit sí asocia usuarios a unidades');
select test_helpers.logout();

-- 10. Auditoría ---------------------------------------------------------------------------------
select test_helpers.login('40000000-0000-0000-0000-0000000000a1');
select test_helpers.assert(exists (select 1 from public.audit_logs where action = 'business_units.insert' and organization_id = '50000000-0000-0000-0000-00000000000a'),
  'la creación de unidades queda auditada');
select test_helpers.assert(exists (select 1 from public.audit_logs where action = 'membership_business_units.insert'),
  'las asociaciones usuario-unidad quedan auditadas');
select test_helpers.assert(exists (select 1 from public.audit_logs where action = 'roles.insert' and entity_id = '60000000-0000-0000-0000-000000000002'),
  'la creación de roles queda auditada');
select test_helpers.assert(not exists (select 1 from public.audit_logs where organization_id = '50000000-0000-0000-0000-00000000000b'),
  'la auditoría de Beta es invisible para Alfa');
select test_helpers.logout();

rollback;
do $$ begin raise notice 'Todas las pruebas del portal empresarial pasaron.'; end $$;
