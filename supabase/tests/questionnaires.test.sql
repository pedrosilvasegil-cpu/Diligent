-- =============================================================================
-- Constructor de cuestionarios (v0.7.0): versiones inmutables, validación al publicar,
-- permisos, evaluaciones que conservan su versión y aislamiento entre dos empresas.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('92000000-0000-0000-0000-00000000000a', 'super@q.local'),
  ('92000000-0000-0000-0000-0000000000a1', 'admin.alfa@q.local'),
  ('92000000-0000-0000-0000-0000000000a2', 'oficial.alfa@q.local'),
  ('92000000-0000-0000-0000-0000000000a3', 'analista.alfa@q.local'),
  ('92000000-0000-0000-0000-0000000000b1', 'admin.beta@q.local');
insert into public.platform_admins (user_id) values ('92000000-0000-0000-0000-00000000000a');
insert into auth.mfa_factors (user_id, status) values ('92000000-0000-0000-0000-00000000000a', 'verified');

select test_helpers.login('92000000-0000-0000-0000-00000000000a', 'aal2');
insert into public.organizations (id, name, slug) values
  ('b2000000-0000-0000-0000-00000000000a', 'Alfa Cuestionarios', 'alfa-q'),
  ('b2000000-0000-0000-0000-00000000000b', 'Beta Cuestionarios', 'beta-q');
insert into public.organization_modules (organization_id, module_key, enabled)
select o, m, true from (values ('b2000000-0000-0000-0000-00000000000a'::uuid), ('b2000000-0000-0000-0000-00000000000b'::uuid)) o(o),
  (values ('third_party_dd'), ('questionnaires')) m(m);
insert into public.memberships (organization_id, user_id, role_id)
select v.o, v.u, r.id from (values
  ('b2000000-0000-0000-0000-00000000000a'::uuid, '92000000-0000-0000-0000-0000000000a1'::uuid, 'admin'),
  ('b2000000-0000-0000-0000-00000000000a'::uuid, '92000000-0000-0000-0000-0000000000a2'::uuid, 'compliance_officer'),
  ('b2000000-0000-0000-0000-00000000000a'::uuid, '92000000-0000-0000-0000-0000000000a3'::uuid, 'analyst'),
  ('b2000000-0000-0000-0000-00000000000b'::uuid, '92000000-0000-0000-0000-0000000000b1'::uuid, 'admin')) v(o, u, k)
join public.roles r on r.organization_id = v.o and r.key = v.k;
select test_helpers.logout();

-- 1. Permisos por rol --------------------------------------------------------------------------
select test_helpers.assert(
  (select permissions @> array['questionnaires.create','questionnaires.edit','questionnaires.approve']
     from public.roles where organization_id = 'b2000000-0000-0000-0000-00000000000a' and key = 'compliance_officer')
  and (select permissions @> array['questionnaires.approve'] from public.roles where organization_id = 'b2000000-0000-0000-0000-00000000000a' and key = 'admin')
  and not (select permissions && array['questionnaires.create','questionnaires.edit','questionnaires.approve','questionnaires.delete']
     from public.roles where organization_id = 'b2000000-0000-0000-0000-00000000000a' and key = 'analyst'),
  'administran el administrador y el oficial; el analista solo consulta');

-- 2. Construcción (administrador de Alfa) ----------------------------------------------------------
select test_helpers.login('92000000-0000-0000-0000-0000000000a1');
insert into public.third_parties (id, organization_id, name) values
  ('c2000000-0000-0000-0000-0000000000a1', 'b2000000-0000-0000-0000-00000000000a', 'Proveedor Q Alfa');
insert into public.questionnaires (id, organization_id, name, description) values
  ('d2000000-0000-0000-0000-0000000000a1', 'b2000000-0000-0000-0000-00000000000a', 'Debida diligencia proveedores', 'Cuestionario base');
insert into public.questionnaire_third_party_types (questionnaire_id, type_id, organization_id)
select 'd2000000-0000-0000-0000-0000000000a1', id, organization_id from public.third_party_types
 where organization_id = 'b2000000-0000-0000-0000-00000000000a' and key = 'supplier';
insert into public.questionnaire_versions (id, organization_id, questionnaire_id, version_number) values
  ('e2000000-0000-0000-0000-0000000000a1', 'b2000000-0000-0000-0000-00000000000a', 'd2000000-0000-0000-0000-0000000000a1', 1);
insert into public.questionnaire_sections (id, organization_id, version_id, title, position) values
  ('f2000000-0000-0000-0000-0000000000a1', 'b2000000-0000-0000-0000-00000000000a', 'e2000000-0000-0000-0000-0000000000a1', 'Datos generales', 1);
insert into public.questionnaire_questions (id, organization_id, version_id, section_id, type, title, required, position, is_scored, weight, category) values
  ('a2000000-0000-0000-0000-0000000000a1', 'b2000000-0000-0000-0000-00000000000a', 'e2000000-0000-0000-0000-0000000000a1', 'f2000000-0000-0000-0000-0000000000a1', 'yes_no', '¿Trabaja con entidades públicas?', true, 1, true, 3, 'Integridad'),
  ('a2000000-0000-0000-0000-0000000000a2', 'b2000000-0000-0000-0000-00000000000a', 'e2000000-0000-0000-0000-0000000000a1', 'f2000000-0000-0000-0000-0000000000a1', 'long_text', 'Describa los contratos públicos', false, 2, false, 1, null);
select test_helpers.assert(true, 'el administrador construye un borrador');
select test_helpers.assert_fails(
  $$insert into public.questionnaire_options (organization_id, version_id, question_id, label, value) values ('b2000000-0000-0000-0000-00000000000a', 'e2000000-0000-0000-0000-0000000000a1', 'a2000000-0000-0000-0000-0000000000a2', 'No', 'no')$$,
  'una pregunta de texto no admite opciones');
select test_helpers.assert_fails(
  $$update public.questionnaire_questions set is_scored = true where id = 'a2000000-0000-0000-0000-0000000000a2'$$,
  'una pregunta de texto no se califica');

-- Condición: la pregunta 2 solo se muestra si la 1 es «sí».
select public.replace_question_options('a2000000-0000-0000-0000-0000000000a1',
  '[{"label":"Sí","value":"yes","risk_score":80,"is_critical":true,"requires_document":true},{"label":"No","value":"no","risk_score":0}]'::jsonb);
update public.questionnaire_questions set visible_if_question_id = 'a2000000-0000-0000-0000-0000000000a1',
  visible_if_operator = 'equals', visible_if_value = '"yes"'::jsonb where id = 'a2000000-0000-0000-0000-0000000000a2';
select test_helpers.assert(
  (select count(*) from public.questionnaire_options where question_id = 'a2000000-0000-0000-0000-0000000000a1') = 2,
  'las opciones se reemplazan de forma atómica');
select test_helpers.assert_fails(
  $$update public.questionnaire_questions set visible_if_operator = null where id = 'a2000000-0000-0000-0000-0000000000a2'$$,
  'la condición se define completa (pregunta y operador)');
select test_helpers.assert_fails(
  $$update public.questionnaire_questions set visible_if_question_id = id, visible_if_operator = 'equals' where id = 'a2000000-0000-0000-0000-0000000000a1'$$,
  'una pregunta no depende de sí misma');

-- 3. Publicación validada ----------------------------------------------------------------------------
insert into public.questionnaire_questions (id, organization_id, version_id, section_id, type, title, position) values
  ('a2000000-0000-0000-0000-0000000000a3', 'b2000000-0000-0000-0000-00000000000a', 'e2000000-0000-0000-0000-0000000000a1', 'f2000000-0000-0000-0000-0000000000a1', 'single_choice', 'Tamaño de la empresa', 3);
select test_helpers.assert_fails(
  $$update public.questionnaire_versions set status = 'published' where id = 'e2000000-0000-0000-0000-0000000000a1'$$,
  'no se publica con una pregunta de opciones sin opciones');
select test_helpers.assert(
  array_to_string(public.questionnaire_version_problems('e2000000-0000-0000-0000-0000000000a1'), ' ') like '%al menos 2 opciones%',
  'la validación explica el problema');
select public.replace_question_options('a2000000-0000-0000-0000-0000000000a3',
  '[{"label":"Pequeña","value":"small","risk_score":10},{"label":"Grande","value":"large","risk_score":0}]'::jsonb);
-- condición hacia una pregunta posterior
update public.questionnaire_questions set visible_if_question_id = 'a2000000-0000-0000-0000-0000000000a3',
  visible_if_operator = 'equals', visible_if_value = '"large"'::jsonb where id = 'a2000000-0000-0000-0000-0000000000a1';
select test_helpers.assert_fails(
  $$update public.questionnaire_versions set status = 'published' where id = 'e2000000-0000-0000-0000-0000000000a1'$$,
  'no se publica con una condición que depende de una pregunta posterior');
update public.questionnaire_questions set visible_if_question_id = null, visible_if_operator = null, visible_if_value = null
 where id = 'a2000000-0000-0000-0000-0000000000a1';

-- Reordenar
select public.reorder_questionnaire_items('question', array['a2000000-0000-0000-0000-0000000000a1','a2000000-0000-0000-0000-0000000000a2','a2000000-0000-0000-0000-0000000000a3']::uuid[]);
select test_helpers.assert(
  (select position from public.questionnaire_questions where id = 'a2000000-0000-0000-0000-0000000000a3') = 3,
  'el reordenamiento actualiza las posiciones');
select test_helpers.logout();

-- El analista no publica ni edita
select test_helpers.login('92000000-0000-0000-0000-0000000000a3');
select test_helpers.assert((select count(*) from public.questionnaires) = 1, 'el analista ve los cuestionarios');
with u as (update public.questionnaire_versions set status = 'published' where id = 'e2000000-0000-0000-0000-0000000000a1' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'el analista no publica');
with u as (update public.questionnaire_questions set title = 'Hackeado' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'el analista no edita preguntas');
select test_helpers.assert_fails(
  $$insert into public.questionnaires (organization_id, name) values ('b2000000-0000-0000-0000-00000000000a', 'No permitido')$$,
  'el analista no crea cuestionarios');
select test_helpers.assert_fails(
  $$insert into public.questionnaire_assessments (organization_id, third_party_id, questionnaire_id, version_id) values ('b2000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-0000000000a1', 'd2000000-0000-0000-0000-0000000000a1', 'e2000000-0000-0000-0000-0000000000a1')$$,
  'no se evalúa con una versión en borrador');
select test_helpers.logout();

-- 4. El oficial de cumplimiento publica ----------------------------------------------------------------
select test_helpers.login('92000000-0000-0000-0000-0000000000a2');
update public.questionnaire_versions set status = 'published' where id = 'e2000000-0000-0000-0000-0000000000a1';
select test_helpers.assert(
  (select status = 'published' and published_at is not null and published_by is not null
     from public.questionnaire_versions where id = 'e2000000-0000-0000-0000-0000000000a1'),
  'el oficial de cumplimiento publica y queda registrado quién y cuándo');
select test_helpers.assert_fails(
  $$update public.questionnaire_questions set title = 'Cambio' where id = 'a2000000-0000-0000-0000-0000000000a1'$$,
  'la versión publicada es inmutable (editar pregunta)');
select test_helpers.assert_fails(
  $$insert into public.questionnaire_questions (organization_id, version_id, section_id, type, title) values ('b2000000-0000-0000-0000-00000000000a', 'e2000000-0000-0000-0000-0000000000a1', 'f2000000-0000-0000-0000-0000000000a1', 'email', 'Nueva')$$,
  'la versión publicada es inmutable (agregar pregunta)');
select test_helpers.assert_fails(
  $$delete from public.questionnaire_options where version_id = 'e2000000-0000-0000-0000-0000000000a1'$$,
  'la versión publicada es inmutable (borrar opciones)');
select test_helpers.assert_fails(
  $$update public.questionnaire_sections set title = 'Otro' where version_id = 'e2000000-0000-0000-0000-0000000000a1'$$,
  'la versión publicada es inmutable (secciones)');
select test_helpers.assert_fails(
  $$update public.questionnaire_versions set change_notes = 'x' where id = 'e2000000-0000-0000-0000-0000000000a1'$$,
  'las notas de una versión publicada no se modifican');
select test_helpers.assert_fails(
  $$delete from public.questionnaire_versions where id = 'e2000000-0000-0000-0000-0000000000a1'$$,
  'una versión publicada no se elimina');
select test_helpers.assert_fails(
  $$delete from public.questionnaires where id = 'd2000000-0000-0000-0000-0000000000a1'$$,
  'un cuestionario con versiones publicadas no se elimina');
select test_helpers.logout();

-- 5. Evaluación sobre v1 y nueva versión v2 ---------------------------------------------------------------
select test_helpers.login('92000000-0000-0000-0000-0000000000a3');
insert into public.questionnaire_assessments (id, organization_id, third_party_id, questionnaire_id, version_id) values
  ('a3000000-0000-0000-0000-0000000000a1', 'b2000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-0000000000a1', 'd2000000-0000-0000-0000-0000000000a1', 'e2000000-0000-0000-0000-0000000000a1');
insert into public.questionnaire_answers (organization_id, assessment_id, version_id, question_id, value) values
  ('b2000000-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-0000000000a1', 'e2000000-0000-0000-0000-0000000000a1', 'a2000000-0000-0000-0000-0000000000a1', '"yes"'::jsonb);
select test_helpers.assert(true, 'el analista evalúa con la versión publicada y responde');
select test_helpers.logout();

select test_helpers.login('92000000-0000-0000-0000-0000000000a1');
select public.clone_questionnaire_version('e2000000-0000-0000-0000-0000000000a1', 'd2000000-0000-0000-0000-0000000000a1', 'Ajuste de umbrales');
select test_helpers.assert(
  (select count(*) from public.questionnaire_versions where questionnaire_id = 'd2000000-0000-0000-0000-0000000000a1') = 2
  and (select count(*) from public.questionnaire_questions q join public.questionnaire_versions v on v.id = q.version_id and v.version_number = 2) = 3
  and (select count(*) from public.questionnaire_options o join public.questionnaire_versions v on v.id = o.version_id and v.version_number = 2) = 4,
  'la nueva versión copia secciones, preguntas y opciones');
select test_helpers.assert(
  (select visible_if_question_id is not null and visible_if_question_id <> 'a2000000-0000-0000-0000-0000000000a1'
     from public.questionnaire_questions q join public.questionnaire_versions v on v.id = q.version_id and v.version_number = 2
    where q.title = 'Describa los contratos públicos'),
  'la condición de la copia apunta a la pregunta de la nueva versión');
select test_helpers.assert_fails(
  $$select public.clone_questionnaire_version('e2000000-0000-0000-0000-0000000000a1', 'd2000000-0000-0000-0000-0000000000a1')$$,
  'solo puede haber un borrador por cuestionario');
update public.questionnaire_options set risk_score = 95
 where version_id = (select id from public.questionnaire_versions where questionnaire_id = 'd2000000-0000-0000-0000-0000000000a1' and version_number = 2)
   and value = 'yes';
update public.questionnaire_versions set status = 'published'
 where questionnaire_id = 'd2000000-0000-0000-0000-0000000000a1' and version_number = 2;
select test_helpers.assert(
  (select status from public.questionnaire_versions where questionnaire_id = 'd2000000-0000-0000-0000-0000000000a1' and version_number = 1) = 'archived'
  and (select status from public.questionnaire_versions where questionnaire_id = 'd2000000-0000-0000-0000-0000000000a1' and version_number = 2) = 'published',
  'al publicar v2, v1 queda archivada');
select test_helpers.assert(
  (select risk_score from public.questionnaire_options where version_id = 'e2000000-0000-0000-0000-0000000000a1' and value = 'yes') = 80,
  'v1 conserva sus puntajes originales');
select test_helpers.assert(
  (select version_id from public.questionnaire_assessments where id = 'a3000000-0000-0000-0000-0000000000a1') = 'e2000000-0000-0000-0000-0000000000a1',
  'la evaluación existente conserva la versión con la que se creó');
select test_helpers.assert_fails(
  $$insert into public.questionnaire_assessments (organization_id, third_party_id, questionnaire_id, version_id) values ('b2000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-0000000000a1', 'd2000000-0000-0000-0000-0000000000a1', 'e2000000-0000-0000-0000-0000000000a1')$$,
  'no se crean evaluaciones nuevas con una versión archivada');
select test_helpers.assert_fails(
  $$delete from public.questionnaire_versions where id = 'e2000000-0000-0000-0000-0000000000a1'$$,
  'una versión con evaluaciones no se elimina');
select test_helpers.assert_fails(
  $$update public.questionnaire_assessments set version_id = (select id from public.questionnaire_versions where questionnaire_id = 'd2000000-0000-0000-0000-0000000000a1' and version_number = 2) where id = 'a3000000-0000-0000-0000-0000000000a1'$$,
  'la evaluación no cambia de versión');
select test_helpers.logout();

select test_helpers.login('92000000-0000-0000-0000-0000000000a3');
select test_helpers.assert_fails(
  $$insert into public.questionnaire_answers (organization_id, assessment_id, version_id, question_id, value)
    select 'b2000000-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-0000000000a1', 'e2000000-0000-0000-0000-0000000000a1', q.id, '"x"'::jsonb
      from public.questionnaire_questions q join public.questionnaire_versions v on v.id = q.version_id and v.version_number = 2 limit 1$$,
  'una respuesta no puede apuntar a una pregunta de otra versión');
update public.questionnaire_assessments set status = 'submitted' where id = 'a3000000-0000-0000-0000-0000000000a1';
select test_helpers.assert_fails(
  $$update public.questionnaire_answers set value = '"no"'::jsonb where assessment_id = 'a3000000-0000-0000-0000-0000000000a1'$$,
  'enviada la evaluación, sus respuestas no cambian');
select test_helpers.logout();

-- 6. Archivar -----------------------------------------------------------------------------------------------
select test_helpers.login('92000000-0000-0000-0000-0000000000a3');
with u as (update public.questionnaire_versions set status = 'archived' where questionnaire_id = 'd2000000-0000-0000-0000-0000000000a1' and status = 'published' returning 1)
select test_helpers.assert((select count(*) from u) = 0, 'el analista no archiva');
select test_helpers.logout();
select test_helpers.login('92000000-0000-0000-0000-0000000000a2');
update public.questionnaire_versions set status = 'archived' where questionnaire_id = 'd2000000-0000-0000-0000-0000000000a1' and status = 'published';
select test_helpers.assert(
  (select count(*) from public.questionnaire_versions where status = 'archived' and archived_at is not null) = 2,
  'el oficial archiva la versión publicada');
select test_helpers.assert_fails(
  $$update public.questionnaire_versions set status = 'published' where questionnaire_id = 'd2000000-0000-0000-0000-0000000000a1' and version_number = 1$$,
  'una versión archivada no vuelve a publicarse');
select test_helpers.logout();

-- 7. Aislamiento entre empresas ----------------------------------------------------------------------------------
select set_config('test.alfa_type', (select id::text from public.third_party_types
  where organization_id = 'b2000000-0000-0000-0000-00000000000a' and key = 'supplier'), false);
select test_helpers.login('92000000-0000-0000-0000-0000000000b1');
select test_helpers.assert((select count(*) from public.questionnaires) = 0, 'Beta no ve los cuestionarios de Alfa');
select test_helpers.assert((select count(*) from public.questionnaire_questions) = 0, 'Beta no ve las preguntas de Alfa');
select test_helpers.assert((select count(*) from public.questionnaire_assessments) = 0, 'Beta no ve las evaluaciones de Alfa');
select test_helpers.assert_fails(
  $$insert into public.questionnaire_versions (organization_id, questionnaire_id, version_number) values ('b2000000-0000-0000-0000-00000000000b', 'd2000000-0000-0000-0000-0000000000a1', 9)$$,
  'Beta no crea versiones en un cuestionario de Alfa');
select test_helpers.assert_fails(
  $$select public.clone_questionnaire_version('e2000000-0000-0000-0000-0000000000a1', 'd2000000-0000-0000-0000-0000000000a1')$$,
  'Beta no clona versiones de Alfa');
insert into public.questionnaires (id, organization_id, name) values ('d2000000-0000-0000-0000-0000000000b1', 'b2000000-0000-0000-0000-00000000000b', 'Debida diligencia proveedores');
select test_helpers.assert(true, 'el mismo nombre puede existir en otra empresa');
insert into public.questionnaire_versions (id, organization_id, questionnaire_id, version_number) values
  ('e2000000-0000-0000-0000-0000000000b1', 'b2000000-0000-0000-0000-00000000000b', 'd2000000-0000-0000-0000-0000000000b1', 1);
select test_helpers.assert_fails(
  $$insert into public.questionnaire_sections (organization_id, version_id, title) values ('b2000000-0000-0000-0000-00000000000b', 'e2000000-0000-0000-0000-0000000000a1', 'Intrusa')$$,
  'no se agregan secciones a una versión de otra empresa');
select test_helpers.assert_fails(
  $$insert into public.questionnaire_third_party_types (questionnaire_id, type_id, organization_id)
    values ('d2000000-0000-0000-0000-0000000000b1', current_setting('test.alfa_type')::uuid, 'b2000000-0000-0000-0000-00000000000b')$$,
  'no se asocian tipos de tercero de otra empresa');
select test_helpers.logout();

-- 8. Módulo desactivado ---------------------------------------------------------------------------------------------
select test_helpers.login('92000000-0000-0000-0000-00000000000a', 'aal2');
update public.organization_modules set enabled = false
 where organization_id = 'b2000000-0000-0000-0000-00000000000a' and module_key = 'questionnaires';
select test_helpers.logout();
select test_helpers.login('92000000-0000-0000-0000-0000000000a1');
select test_helpers.assert((select count(*) from public.questionnaires) = 0, 'módulo desactivado: cuestionarios ocultos');
select test_helpers.logout();
select test_helpers.assert(
  (select count(*) from public.questionnaire_versions where organization_id = 'b2000000-0000-0000-0000-00000000000a') = 2,
  'desactivar el módulo conserva las versiones');

-- 9. Auditoría -----------------------------------------------------------------------------------------------------
select test_helpers.assert(
  exists (select 1 from public.audit_logs where entity_type = 'questionnaire_versions' and organization_id = 'b2000000-0000-0000-0000-00000000000a'),
  'los cambios de versiones quedan auditados');

do $$ begin raise notice 'Todas las pruebas de cuestionarios pasaron.'; end $$;
rollback;
