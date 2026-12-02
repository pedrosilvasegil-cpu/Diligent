-- =============================================================================
-- Motor de riesgo (v0.8.0): metodología versionada e inmutable, resultados que conservan
-- reglas y parámetros, ajuste justificado del oficial y aislamiento entre dos empresas.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('93000000-0000-0000-0000-00000000000a', 'super@r.local'),
  ('93000000-0000-0000-0000-0000000000a1', 'admin.alfa@r.local'),
  ('93000000-0000-0000-0000-0000000000a2', 'oficial.alfa@r.local'),
  ('93000000-0000-0000-0000-0000000000a3', 'analista.alfa@r.local'),
  ('93000000-0000-0000-0000-0000000000b1', 'admin.beta@r.local');
insert into public.platform_admins (user_id) values ('93000000-0000-0000-0000-00000000000a');
insert into auth.mfa_factors (user_id, status) values ('93000000-0000-0000-0000-00000000000a', 'verified');

select test_helpers.login('93000000-0000-0000-0000-00000000000a', 'aal2');
insert into public.organizations (id, name, slug) values
  ('b3000000-0000-0000-0000-00000000000a', 'Alfa Riesgo', 'alfa-r'),
  ('b3000000-0000-0000-0000-00000000000b', 'Beta Riesgo', 'beta-r');
insert into public.organization_modules (organization_id, module_key, enabled)
select o, m, true from (values ('b3000000-0000-0000-0000-00000000000a'::uuid), ('b3000000-0000-0000-0000-00000000000b'::uuid)) o(o),
  (values ('third_party_dd'), ('questionnaires'), ('risk_engine')) m(m);
insert into public.memberships (organization_id, user_id, role_id)
select v.o, v.u, r.id from (values
  ('b3000000-0000-0000-0000-00000000000a'::uuid, '93000000-0000-0000-0000-0000000000a1'::uuid, 'admin'),
  ('b3000000-0000-0000-0000-00000000000a'::uuid, '93000000-0000-0000-0000-0000000000a2'::uuid, 'compliance_officer'),
  ('b3000000-0000-0000-0000-00000000000a'::uuid, '93000000-0000-0000-0000-0000000000a3'::uuid, 'analyst'),
  ('b3000000-0000-0000-0000-00000000000b'::uuid, '93000000-0000-0000-0000-0000000000b1'::uuid, 'admin')) v(o, u, k)
join public.roles r on r.organization_id = v.o and r.key = v.k;
select test_helpers.logout();

select test_helpers.assert(
  (select permissions @> array['risk.view','risk.edit','risk.approve','risk.admin'] from public.roles where organization_id = 'b3000000-0000-0000-0000-00000000000a' and key = 'compliance_officer')
  and (select permissions @> array['risk.view'] and not permissions && array['risk.edit','risk.approve','risk.admin'] from public.roles where organization_id = 'b3000000-0000-0000-0000-00000000000a' and key = 'analyst'),
  'el oficial administra el riesgo; el analista solo consulta');

-- Datos base: tercero y cuestionario publicado (Alfa)
select test_helpers.login('93000000-0000-0000-0000-0000000000a1');
insert into public.third_parties (id, organization_id, name) values
  ('c3000000-0000-0000-0000-0000000000a1', 'b3000000-0000-0000-0000-00000000000a', 'Proveedor R1'),
  ('c3000000-0000-0000-0000-0000000000a2', 'b3000000-0000-0000-0000-00000000000a', 'Proveedor R2');
insert into public.questionnaires (id, organization_id, name) values ('d3000000-0000-0000-0000-0000000000a1', 'b3000000-0000-0000-0000-00000000000a', 'DD base');
insert into public.questionnaire_versions (id, organization_id, questionnaire_id, version_number) values
  ('e3000000-0000-0000-0000-0000000000a1', 'b3000000-0000-0000-0000-00000000000a', 'd3000000-0000-0000-0000-0000000000a1', 1);
insert into public.questionnaire_sections (id, organization_id, version_id, title, position) values
  ('f3000000-0000-0000-0000-0000000000a1', 'b3000000-0000-0000-0000-00000000000a', 'e3000000-0000-0000-0000-0000000000a1', 'General', 1);
insert into public.questionnaire_questions (id, organization_id, version_id, section_id, type, title, position, is_scored, weight) values
  ('a3000000-0000-0000-0000-0000000000a1', 'b3000000-0000-0000-0000-00000000000a', 'e3000000-0000-0000-0000-0000000000a1', 'f3000000-0000-0000-0000-0000000000a1', 'yes_no', '¿Tiene sanciones?', 1, true, 1);
select public.replace_question_options('a3000000-0000-0000-0000-0000000000a1',
  '[{"label":"Sí","value":"yes","risk_score":90,"is_critical":true},{"label":"No","value":"no","risk_score":0}]'::jsonb);
select test_helpers.logout();
select test_helpers.login('93000000-0000-0000-0000-0000000000a2');
update public.questionnaire_versions set status = 'published' where id = 'e3000000-0000-0000-0000-0000000000a1';
select test_helpers.logout();

-- 1. Metodología: validación y publicación -------------------------------------------------------------------
select set_config('test.cfg_ok', '{"levels":[{"key":"low","name":"Bajo","min":0,"map":"low"},{"key":"medium","name":"Medio","min":34,"map":"medium"},{"key":"high","name":"Alto","min":67,"map":"high"}],"validity_days":180}', false);
select test_helpers.login('93000000-0000-0000-0000-0000000000a2');
insert into public.risk_methodology_versions (id, organization_id, version_number, config) values
  ('11000000-0000-0000-0000-0000000000a1', 'b3000000-0000-0000-0000-00000000000a', 1,
   '{"levels":[{"key":"low","name":"Bajo","min":0,"map":"low"},{"key":"high","name":"Alto","min":50,"map":"high"},{"key":"medium","name":"Medio","min":40,"map":"medium"}]}');
select test_helpers.assert_fails(
  $$update public.risk_methodology_versions set status = 'published' where id = '11000000-0000-0000-0000-0000000000a1'$$,
  'no se publica una metodología con umbrales no crecientes');
update public.risk_methodology_versions set config = current_setting('test.cfg_ok')::jsonb where id = '11000000-0000-0000-0000-0000000000a1';
select test_helpers.assert(true, 'el borrador de la metodología se edita');
select test_helpers.assert(
  array_to_string(public.risk_config_problems('{"levels":[{"key":"a","name":"A","min":10,"map":"low"},{"key":"b","name":"B","min":20,"map":"zzz"}]}'::jsonb), ' ') like '%comenzar en 0%',
  'la validación explica los problemas (primer nivel y equivalencias)');
select test_helpers.logout();

select test_helpers.login('93000000-0000-0000-0000-0000000000a3');
select test_helpers.assert((select count(*) from public.risk_methodology_versions) = 1, 'el analista ve la metodología');
with u as (update public.risk_methodology_versions set status = 'published' where id = '11000000-0000-0000-0000-0000000000a1' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'el analista no publica la metodología');
select test_helpers.assert_fails(
  $$insert into public.risk_methodology_versions (organization_id, version_number, config) values ('b3000000-0000-0000-0000-00000000000a', 2, '{}')$$,
  'el analista no crea versiones de la metodología');
select test_helpers.logout();

select test_helpers.login('93000000-0000-0000-0000-0000000000a2');
update public.risk_methodology_versions set status = 'published' where id = '11000000-0000-0000-0000-0000000000a1';
select test_helpers.assert(
  (select status = 'published' and published_by is not null from public.risk_methodology_versions where id = '11000000-0000-0000-0000-0000000000a1'),
  'el oficial publica la metodología');
select test_helpers.assert_fails(
  $$update public.risk_methodology_versions set config = '{"levels":[]}' where id = '11000000-0000-0000-0000-0000000000a1'$$,
  'la metodología publicada es inmutable');
select test_helpers.assert_fails(
  $$delete from public.risk_methodology_versions where id = '11000000-0000-0000-0000-0000000000a1'$$,
  'la metodología publicada no se elimina');
select test_helpers.logout();

-- 2. Resultados: integridad -------------------------------------------------------------------------------------
select test_helpers.login('93000000-0000-0000-0000-0000000000a3');
insert into public.questionnaire_assessments (id, organization_id, third_party_id, questionnaire_id, version_id) values
  ('a4000000-0000-0000-0000-0000000000a1', 'b3000000-0000-0000-0000-00000000000a', 'c3000000-0000-0000-0000-0000000000a1', 'd3000000-0000-0000-0000-0000000000a1', 'e3000000-0000-0000-0000-0000000000a1'),
  ('a4000000-0000-0000-0000-0000000000a2', 'b3000000-0000-0000-0000-00000000000a', 'c3000000-0000-0000-0000-0000000000a2', 'd3000000-0000-0000-0000-0000000000a1', 'e3000000-0000-0000-0000-0000000000a1');
select test_helpers.assert_fails(
  $$insert into public.risk_results (organization_id, assessment_id, third_party_id, methodology_version_id, questionnaire_version_id, config_snapshot, inputs, detail, auto_score, auto_level)
    values ('b3000000-0000-0000-0000-00000000000a', 'a4000000-0000-0000-0000-0000000000a1', 'c3000000-0000-0000-0000-0000000000a1', '11000000-0000-0000-0000-0000000000a1', 'e3000000-0000-0000-0000-0000000000a1', '{"levels":[{"key":"low","name":"Bajo","min":0,"map":"low"}]}', '{}', '{}', 10, 'low')$$,
  'el resultado debe conservar exactamente la metodología utilizada');
select test_helpers.assert_fails(
  $$insert into public.risk_results (organization_id, assessment_id, third_party_id, methodology_version_id, questionnaire_version_id, config_snapshot, inputs, detail, auto_score, auto_level)
    values ('b3000000-0000-0000-0000-00000000000a', 'a4000000-0000-0000-0000-0000000000a1', 'c3000000-0000-0000-0000-0000000000a1', '11000000-0000-0000-0000-0000000000a1', 'e3000000-0000-0000-0000-0000000000a1', current_setting('test.cfg_ok')::jsonb, '{}', '{}', 80, 'low')$$,
  'el nivel automático no puede ser inferior al que corresponde al puntaje');
select test_helpers.assert_fails(
  $$insert into public.risk_results (organization_id, assessment_id, third_party_id, methodology_version_id, questionnaire_version_id, config_snapshot, inputs, detail, auto_score, auto_level)
    values ('b3000000-0000-0000-0000-00000000000a', 'a4000000-0000-0000-0000-0000000000a1', 'c3000000-0000-0000-0000-0000000000a2', '11000000-0000-0000-0000-0000000000a1', 'e3000000-0000-0000-0000-0000000000a1', current_setting('test.cfg_ok')::jsonb, '{}', '{}', 10, 'low')$$,
  'el resultado debe corresponder al tercero de la evaluación');
select test_helpers.assert_fails(
  $$insert into public.risk_results (organization_id, assessment_id, third_party_id, methodology_version_id, questionnaire_version_id, config_snapshot, inputs, detail, auto_score, auto_level)
    values ('b3000000-0000-0000-0000-00000000000a', 'a4000000-0000-0000-0000-0000000000a1', 'c3000000-0000-0000-0000-0000000000a1', '11000000-0000-0000-0000-0000000000a1', 'e3000000-0000-0000-0000-0000000000a1', current_setting('test.cfg_ok')::jsonb, '{}', '{}', 10, 'inventado')$$,
  'el nivel automático debe existir en la metodología');
-- Resultado correcto: puntaje 30 y escalamiento a «medio» por una regla
insert into public.risk_results (id, organization_id, assessment_id, third_party_id, methodology_version_id, questionnaire_version_id, config_snapshot, inputs, detail, auto_score, auto_level)
values ('21000000-0000-0000-0000-0000000000a1', 'b3000000-0000-0000-0000-00000000000a', 'a4000000-0000-0000-0000-0000000000a1', 'c3000000-0000-0000-0000-0000000000a1', '11000000-0000-0000-0000-0000000000a1', 'e3000000-0000-0000-0000-0000000000a1', current_setting('test.cfg_ok')::jsonb, '{"answers":{}}', '{"explanation":["escalado por alerta crítica"]}', 30, 'medium');
insert into public.risk_results (id, organization_id, assessment_id, third_party_id, methodology_version_id, questionnaire_version_id, config_snapshot, inputs, detail, auto_score, auto_level)
values ('21000000-0000-0000-0000-0000000000a2', 'b3000000-0000-0000-0000-00000000000a', 'a4000000-0000-0000-0000-0000000000a2', 'c3000000-0000-0000-0000-0000000000a2', '11000000-0000-0000-0000-0000000000a1', 'e3000000-0000-0000-0000-0000000000a1', current_setting('test.cfg_ok')::jsonb, '{}', '{}', 75, 'high');
select test_helpers.assert(true, 'el analista registra resultados calculados por el servidor');
select test_helpers.assert(
  (select approved_level is null and not adjusted from public.risk_results where id = '21000000-0000-0000-0000-0000000000a1'),
  'un resultado nuevo nace sin calificación aprobada');
with u as (update public.risk_results set auto_level = 'low' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'los resultados no se editan por la API');
with d as (delete from public.risk_results returning 1)
select test_helpers.assert((select count(*) from d) = 0, 'los resultados no se eliminan');
select test_helpers.assert_fails(
  $$select public.approve_risk_result('21000000-0000-0000-0000-0000000000a1', 'medium')$$,
  'el analista no aprueba la calificación final');
select test_helpers.logout();

-- 3. Aprobación y ajuste justificado -----------------------------------------------------------------------------
select test_helpers.login('93000000-0000-0000-0000-0000000000a2');
select public.approve_risk_result('21000000-0000-0000-0000-0000000000a1', 'medium');
select test_helpers.assert(
  (select approved_level = 'medium' and not adjusted and auto_level = 'medium' and approved_by is not null from public.risk_results where id = '21000000-0000-0000-0000-0000000000a1'),
  'el oficial confirma la calificación automática');
select test_helpers.assert(
  (select risk_level = 'medium' and valid_until = current_date + 180 from public.third_party_evaluations where third_party_id = 'c3000000-0000-0000-0000-0000000000a1'),
  'confirmar registra la evaluación del tercero con la vigencia de la metodología');
select test_helpers.assert(
  (select risk_level = 'medium' from public.third_parties where id = 'c3000000-0000-0000-0000-0000000000a1'),
  'el tercero adopta el nivel aprobado');
select test_helpers.assert_fails(
  $$select public.approve_risk_result('21000000-0000-0000-0000-0000000000a1', 'low', 'Justificación suficientemente larga')$$,
  'una calificación ya aprobada no se vuelve a cambiar');
select test_helpers.assert_fails(
  $$select public.approve_risk_result('21000000-0000-0000-0000-0000000000a2', 'medium')$$,
  'ajustar sin justificación se rechaza');
select test_helpers.assert_fails(
  $$select public.approve_risk_result('21000000-0000-0000-0000-0000000000a2', 'medium', 'corta')$$,
  'la justificación debe tener al menos 20 caracteres');
select test_helpers.assert_fails(
  $$select public.approve_risk_result('21000000-0000-0000-0000-0000000000a2', 'critico', 'Justificación suficientemente larga')$$,
  'el nivel debe pertenecer a la metodología utilizada');
select public.approve_risk_result('21000000-0000-0000-0000-0000000000a2', 'medium', 'Se verificaron las sanciones: fueron subsanadas en 2025.');
select test_helpers.assert(
  (select auto_level = 'high' and auto_score = 75 and approved_level = 'medium' and adjusted
          and adjustment_justification like '%subsanadas%' from public.risk_results where id = '21000000-0000-0000-0000-0000000000a2'),
  'el ajuste conserva el resultado automático y el aprobado, con su justificación');
select test_helpers.assert(
  (select count(*) from public.third_party_evaluations where summary like '%Ajuste justificado%') = 1,
  'el ajuste queda en la evaluación del tercero');
select test_helpers.logout();

-- 4. Nueva versión de la metodología: los resultados conservan la anterior ---------------------------------------------
select test_helpers.login('93000000-0000-0000-0000-0000000000a2');
insert into public.risk_methodology_versions (id, organization_id, version_number, config) values
  ('11000000-0000-0000-0000-0000000000a2', 'b3000000-0000-0000-0000-00000000000a', 2,
   '{"levels":[{"key":"low","name":"Bajo","min":0,"map":"low"},{"key":"high","name":"Alto","min":20,"map":"high"}]}');
update public.risk_methodology_versions set status = 'published' where id = '11000000-0000-0000-0000-0000000000a2';
select test_helpers.assert(
  (select status from public.risk_methodology_versions where id = '11000000-0000-0000-0000-0000000000a1') = 'archived',
  'al publicar v2, v1 queda archivada');
select test_helpers.assert(
  (select jsonb_array_length(config_snapshot -> 'levels') = 3 and methodology_version_id = '11000000-0000-0000-0000-0000000000a1'
     from public.risk_results where id = '21000000-0000-0000-0000-0000000000a1'),
  'el resultado existente conserva la metodología con que se calculó');
select test_helpers.assert_fails(
  $$delete from public.risk_methodology_versions where id = '11000000-0000-0000-0000-0000000000a1'$$,
  'una versión con resultados no se elimina');
select test_helpers.logout();

-- 5. Aislamiento entre empresas ----------------------------------------------------------------------------------------
select test_helpers.login('93000000-0000-0000-0000-0000000000b1');
select test_helpers.assert((select count(*) from public.risk_methodology_versions) = 0, 'Beta no ve la metodología de Alfa');
select test_helpers.assert((select count(*) from public.risk_results) = 0, 'Beta no ve los resultados de Alfa');
select test_helpers.assert_fails(
  $$select public.approve_risk_result('21000000-0000-0000-0000-0000000000a1', 'low', 'Intento de ajuste desde otra empresa')$$,
  'Beta no aprueba resultados de Alfa');
insert into public.risk_methodology_versions (id, organization_id, version_number, config) values
  ('11000000-0000-0000-0000-0000000000b1', 'b3000000-0000-0000-0000-00000000000b', 1, current_setting('test.cfg_ok')::jsonb);
select test_helpers.assert(true, 'cada empresa tiene su propia metodología (misma numeración)');
select test_helpers.assert_fails(
  $$insert into public.risk_results (organization_id, assessment_id, third_party_id, methodology_version_id, questionnaire_version_id, config_snapshot, inputs, detail, auto_score, auto_level)
    values ('b3000000-0000-0000-0000-00000000000b', 'a4000000-0000-0000-0000-0000000000a1', 'c3000000-0000-0000-0000-0000000000a1', '11000000-0000-0000-0000-0000000000b1', 'e3000000-0000-0000-0000-0000000000a1', current_setting('test.cfg_ok')::jsonb, '{}', '{}', 10, 'low')$$,
  'no se registran resultados sobre evaluaciones de otra empresa');
select test_helpers.logout();

-- 6. Módulo desactivado y auditoría ---------------------------------------------------------------------------------------
select test_helpers.login('93000000-0000-0000-0000-00000000000a', 'aal2');
update public.organization_modules set enabled = false
 where organization_id = 'b3000000-0000-0000-0000-00000000000a' and module_key = 'risk_engine';
select test_helpers.logout();
select test_helpers.login('93000000-0000-0000-0000-0000000000a2');
select test_helpers.assert((select count(*) from public.risk_results) = 0, 'módulo desactivado: resultados ocultos');
select test_helpers.assert_fails(
  $$select public.approve_risk_result('21000000-0000-0000-0000-0000000000a1', 'low', 'Intento con el módulo desactivado')$$,
  'módulo desactivado: no se aprueba');
select test_helpers.logout();
select test_helpers.assert(
  (select count(*) from public.risk_results where organization_id = 'b3000000-0000-0000-0000-00000000000a') = 2,
  'desactivar el módulo conserva los resultados');
select test_helpers.assert(
  exists (select 1 from public.audit_logs where entity_type = 'risk_results' and action = 'risk_results.update'),
  'la aprobación queda auditada');

do $$ begin raise notice 'Todas las pruebas del motor de riesgo pasaron.'; end $$;
rollback;
