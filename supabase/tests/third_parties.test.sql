-- =============================================================================
-- Gestión de terceros (v0.6.0): tipos, personas vinculadas, evaluaciones, planes,
-- duplicados por empresa, historial y aislamiento entre dos empresas ficticias.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('91000000-0000-0000-0000-00000000000a', 'super@t.local'),
  ('91000000-0000-0000-0000-0000000000a1', 'admin.alfa@t.local'),
  ('91000000-0000-0000-0000-0000000000b1', 'admin.beta@t.local'),
  ('91000000-0000-0000-0000-0000000000a2', 'consulta.alfa@t.local');
insert into public.platform_admins (user_id) values ('91000000-0000-0000-0000-00000000000a');
insert into auth.mfa_factors (user_id, status) values ('91000000-0000-0000-0000-00000000000a', 'verified');

select test_helpers.login('91000000-0000-0000-0000-00000000000a', 'aal2');
insert into public.organizations (id, name, slug) values
  ('b1000000-0000-0000-0000-00000000000a', 'Alfa Terceros', 'alfa-t'),
  ('b1000000-0000-0000-0000-00000000000b', 'Beta Terceros', 'beta-t');
insert into public.organization_modules (organization_id, module_key, enabled)
values ('b1000000-0000-0000-0000-00000000000a', 'third_party_dd', true),
       ('b1000000-0000-0000-0000-00000000000b', 'third_party_dd', true)
on conflict (organization_id, module_key) do update set enabled = true;
insert into public.memberships (organization_id, user_id, role_id)
select v.o, v.u, r.id from (values
  ('b1000000-0000-0000-0000-00000000000a'::uuid, '91000000-0000-0000-0000-0000000000a1'::uuid, 'admin'),
  ('b1000000-0000-0000-0000-00000000000b'::uuid, '91000000-0000-0000-0000-0000000000b1'::uuid, 'admin'),
  ('b1000000-0000-0000-0000-00000000000a'::uuid, '91000000-0000-0000-0000-0000000000a2'::uuid, 'viewer')) v(o, u, k)
join public.roles r on r.organization_id = v.o and r.key = v.k;
select test_helpers.logout();

-- 1. Tipos de sistema sembrados por empresa
select test_helpers.assert(
  (select count(*) from public.third_party_types where organization_id = 'b1000000-0000-0000-0000-00000000000a' and is_system) = 5,
  'cada empresa nace con 5 tipos de sistema');

select test_helpers.login('91000000-0000-0000-0000-0000000000a1');
insert into public.third_party_types (organization_id, key, name)
values ('b1000000-0000-0000-0000-00000000000a', 'distribuidor', 'Distribuidor');
select test_helpers.assert(true, 'el administrador crea un tipo configurable');
select test_helpers.assert_fails(
  $$insert into public.third_party_types (organization_id, key, name, is_system) values ('b1000000-0000-0000-0000-00000000000a', 'falso', 'Falso', true)$$,
  'no se crean tipos de sistema desde la aplicación');
select test_helpers.assert_fails(
  $$delete from public.third_party_types where organization_id = 'b1000000-0000-0000-0000-00000000000a' and key = 'supplier'$$,
  'no se elimina un tipo de sistema');
select test_helpers.assert_fails(
  $$insert into public.third_party_types (organization_id, key, name) values ('b1000000-0000-0000-0000-00000000000b', 'x_beta', 'X Beta')$$,
  'no se crean tipos en otra empresa');

-- 2. Terceros y duplicados exactos por empresa
insert into public.third_parties (id, organization_id, name, tax_id, country, person_type, trade_name, economic_activity)
values ('c1000000-0000-0000-0000-0000000000a1', 'b1000000-0000-0000-0000-00000000000a',
        'Servicios Andinos S.A.C.', '20123456789', 'PE', 'legal', 'Andinos', 'Logística');
select test_helpers.assert(
  (select type_id is not null from public.third_parties where id = 'c1000000-0000-0000-0000-0000000000a1'),
  'sin tipo se asigna "Otro" por defecto');
select test_helpers.assert_fails(
  $$insert into public.third_parties (organization_id, name, tax_id, country) values ('b1000000-0000-0000-0000-00000000000a', 'Otro nombre', '20-123.456.789', 'PE')$$,
  'el mismo documento (normalizado) en la empresa es duplicado');
select test_helpers.logout();

select test_helpers.login('91000000-0000-0000-0000-0000000000b1');
insert into public.third_parties (id, organization_id, name, tax_id, country)
values ('c1000000-0000-0000-0000-0000000000b1', 'b1000000-0000-0000-0000-00000000000b',
        'Servicios Andinos SAC', '20123456789', 'PE');
select test_helpers.assert(true, 'el mismo documento puede existir en otra empresa');
select test_helpers.assert((select count(*) from public.third_parties) = 1, 'Beta solo ve sus terceros');
select test_helpers.assert(
  (select count(*) from public.find_third_party_duplicates('b1000000-0000-0000-0000-00000000000a', 'Servicios Andinos', '20123456789', 'PE')) = 0,
  'la detección de duplicados no revela terceros de otra empresa');
select test_helpers.assert(
  (select count(*) from public.find_third_party_duplicates('b1000000-0000-0000-0000-00000000000b', 'Servicios Andinos S.A.', '20.123.456.789', 'PE') where match_kind = 'tax_id') = 1,
  'detecta duplicado por documento normalizado');
select test_helpers.assert(
  (select count(*) from public.find_third_party_duplicates('b1000000-0000-0000-0000-00000000000b', 'servicios andinos', null, null) where match_kind = 'name') = 1,
  'detecta duplicado por nombre normalizado');
with u as (update public.third_parties set name = 'Hack' where id = 'c1000000-0000-0000-0000-0000000000a1' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'no se edita un tercero de otra empresa');
select test_helpers.assert(
  (select count(*) from public.find_third_party_duplicates('b1000000-0000-0000-0000-00000000000b', 'Servicios Andinos S.A.C.', null, null) where match_kind = 'name') = 1,
  'S.A.C. y SAC se consideran el mismo nombre');
select test_helpers.assert_fails(
  $$insert into public.third_party_related_people (organization_id, third_party_id, role, full_name) values ('b1000000-0000-0000-0000-00000000000b', 'c1000000-0000-0000-0000-0000000000a1', 'legal_representative', 'Intruso')$$,
  'no se vinculan personas a un tercero de otra empresa');
select test_helpers.logout();

-- 3. Personas vinculadas
select test_helpers.login('91000000-0000-0000-0000-0000000000a1');
insert into public.third_party_related_people (organization_id, third_party_id, role, full_name, document_type, document_number, position)
values ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'legal_representative', 'Ana Quispe', 'DNI', '40111222', 'Gerente general'),
       ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'legal_representative', 'Luis Rojas', 'DNI', '40333444', 'Apoderado');
select test_helpers.assert(
  (select count(*) from public.third_party_related_people where role = 'legal_representative') = 2,
  'se admiten múltiples representantes legales');
insert into public.third_party_related_people (organization_id, third_party_id, role, full_name, ownership_percentage)
values ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'shareholder', 'Socio Uno', 60),
       ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'shareholder', 'Socio Dos', 40);
select test_helpers.assert_fails(
  $$insert into public.third_party_related_people (organization_id, third_party_id, role, full_name, ownership_percentage) values ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'shareholder', 'Socio Tres', 1)$$,
  'los accionistas no superan el 100 %');
insert into public.third_party_related_people (organization_id, third_party_id, role, full_name, ownership_percentage, is_pep)
values ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'beneficial_owner', 'Beneficiario Final', 25, true);
select test_helpers.assert(true, 'se registran beneficiarios finales');
select test_helpers.assert_fails(
  $$insert into public.third_party_related_people (organization_id, third_party_id, role, full_name) values ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'shareholder', 'Sin porcentaje')$$,
  'un accionista exige porcentaje');

-- 4. Evaluaciones inmutables y efecto sobre el tercero
insert into public.third_party_evaluations (organization_id, third_party_id, risk_level, summary, valid_until)
values ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'medium', 'Sin hallazgos graves', current_date + 365);
select test_helpers.assert(
  (select risk_level = 'medium' and due_diligence_valid_until = current_date + 365 and last_due_diligence_at = current_date
   from public.third_parties where id = 'c1000000-0000-0000-0000-0000000000a1'),
  'la evaluación actualiza riesgo y vigencia del tercero');
with u as (update public.third_party_evaluations set risk_level = 'low' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'las evaluaciones no se modifican');
with d as (delete from public.third_party_evaluations returning 1)
select test_helpers.assert((select count(*) from d) = 0, 'las evaluaciones no se eliminan');
select test_helpers.assert_fails(
  $$insert into public.third_party_evaluations (organization_id, third_party_id, risk_level, evaluated_at, valid_until) values ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'low', current_date, current_date - 1)$$,
  'la vigencia no puede ser anterior a la evaluación');

-- 5. Planes de acción
insert into public.third_party_action_plans (id, organization_id, third_party_id, title, due_date)
values ('d1000000-0000-0000-0000-0000000000a1', 'b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'Obtener certificado vigente', current_date + 30);
update public.third_party_action_plans set status = 'completed' where id = 'd1000000-0000-0000-0000-0000000000a1';
select test_helpers.assert(
  (select completed_at is not null from public.third_party_action_plans where id = 'd1000000-0000-0000-0000-0000000000a1'),
  'completar un plan registra la fecha de cierre');

-- 6. Historial
select test_helpers.assert(
  (select count(*) from public.third_party_history('c1000000-0000-0000-0000-0000000000a1')) >= 5,
  'el historial reúne cambios del tercero, personas, evaluaciones y planes');
select test_helpers.logout();

-- 7. Consulta (auditor): ve pero no escribe
select test_helpers.login('91000000-0000-0000-0000-0000000000a2');
select test_helpers.assert((select count(*) from public.third_party_related_people) = 5, 'el auditor ve las personas vinculadas');
select test_helpers.assert_fails(
  $$insert into public.third_party_related_people (organization_id, third_party_id, role, full_name) values ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'legal_representative', 'No permitido')$$,
  'el auditor no vincula personas');
select test_helpers.assert_fails(
  $$insert into public.third_party_evaluations (organization_id, third_party_id, risk_level, valid_until) values ('b1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-0000000000a1', 'low', current_date + 10)$$,
  'el auditor no evalúa');
select test_helpers.logout();

-- 8. Módulo deshabilitado: se conservan los datos pero no se accede
select test_helpers.login('91000000-0000-0000-0000-00000000000a', 'aal2');
update public.organization_modules set enabled = false
 where organization_id = 'b1000000-0000-0000-0000-00000000000a' and module_key = 'third_party_dd';
select test_helpers.logout();
select test_helpers.login('91000000-0000-0000-0000-0000000000a1');
select test_helpers.assert((select count(*) from public.third_party_related_people) = 0, 'módulo deshabilitado: personas ocultas');
select test_helpers.assert((select count(*) from public.third_party_evaluations) = 0, 'módulo deshabilitado: evaluaciones ocultas');
select test_helpers.logout();
select test_helpers.assert(
  (select count(*) from public.third_party_related_people where organization_id = 'b1000000-0000-0000-0000-00000000000a') = 5,
  'deshabilitar el módulo no elimina los datos');

do $$ begin raise notice 'Todas las pruebas de terceros pasaron.'; end $$;
rollback;
