-- =============================================================================
-- 20261202001100_questionnaires.sql  (v0.7.0 · constructor de cuestionarios)
--
-- Cuestionarios de debida diligencia por empresa, con versiones:
--   · borrador → publicado → archivado; la versión publicada es INMUTABLE;
--   · secciones, preguntas (12 tipos), opciones con puntaje y alertas críticas,
--     documentación requerida y reglas de visualización condicional;
--   · aplicabilidad por tipo de tercero;
--   · evaluaciones (questionnaire_assessments) ligadas a la versión usada al crearlas.
-- Todo con organization_id, claves compuestas, RLS (módulo activo + permiso) y auditoría.
-- Administran solo quienes tienen questionnaires.* (admin y oficial de cumplimiento).
-- =============================================================================

-- 1. Permisos y roles de sistema ------------------------------------------------------------
insert into public.permissions (key, description, module, action, assignable, sort_order) values
  ('questionnaires.view',    'Ver cuestionarios y sus versiones',                   'questionnaires', 'view',    true, 80),
  ('questionnaires.create',  'Crear y duplicar cuestionarios',                      'questionnaires', 'create',  true, 81),
  ('questionnaires.edit',    'Editar borradores y crear nuevas versiones',          'questionnaires', 'edit',    true, 82),
  ('questionnaires.delete',  'Eliminar cuestionarios y borradores sin uso',         'questionnaires', 'delete',  true, 83),
  ('questionnaires.approve', 'Publicar y archivar versiones de cuestionarios',      'questionnaires', 'approve', true, 85);

create or replace function public.system_role_definitions()
returns table (key text, name text, description text, permissions text[])
language sql
stable
set search_path = ''
as $$
  select * from (values
    ('owner', 'Propietario', 'Control total de la empresa. Único rol que puede otorgar o retirar el rol Propietario.',
      (select array_agg(p.key order by p.sort_order) from public.permissions p where p.assignable)),
    ('admin', 'Administrador empresarial', 'Administra la configuración, la estructura, los usuarios y los roles de la empresa.',
      (select array_agg(p.key order by p.sort_order) from public.permissions p where p.assignable)),
    ('compliance_officer', 'Oficial de cumplimiento', 'Dirige el programa: evalúa, aprueba, exporta y supervisa la auditoría.',
      array['organization.view', 'org_structure.view', 'members.view', 'roles.view', 'audit.view', 'audit.export',
            'third_parties.view', 'third_parties.create', 'third_parties.edit', 'third_parties.evaluate',
            'third_parties.approve', 'third_parties.export', 'third_parties.admin',
            'documents.view', 'documents.create', 'documents.delete', 'documents.export',
            'questionnaires.view', 'questionnaires.create', 'questionnaires.edit', 'questionnaires.delete',
            'questionnaires.approve']),
    ('analyst', 'Analista de cumplimiento', 'Opera la debida diligencia: registra, edita y evalúa terceros.',
      array['organization.view', 'org_structure.view', 'third_parties.view', 'third_parties.create',
            'third_parties.edit', 'third_parties.evaluate', 'third_parties.export',
            'documents.view', 'documents.create', 'documents.export', 'questionnaires.view']),
    ('approver', 'Aprobador', 'Aprueba o rechaza terceros evaluados.',
      array['organization.view', 'org_structure.view', 'third_parties.view', 'third_parties.approve',
            'documents.view']),
    ('requester', 'Solicitante', 'Registra solicitudes de terceros y adjunta documentos.',
      array['organization.view', 'org_structure.view', 'third_parties.view', 'third_parties.create',
            'documents.view', 'documents.create']),
    ('viewer', 'Auditor / consulta', 'Solo lectura y exportación, incluida la auditoría.',
      array['organization.view', 'org_structure.view', 'members.view', 'roles.view', 'audit.view',
            'audit.export', 'third_parties.view', 'third_parties.export', 'documents.view',
            'documents.export', 'questionnaires.view'])
  ) as t(key, name, description, permissions);
$$;

-- Empresas existentes: actualizar los roles de sistema con los permisos nuevos.
update public.roles r set permissions = d.permissions
from public.system_role_definitions() d
where r.is_system and r.key = d.key;

-- 2. Módulo disponible ------------------------------------------------------------------------
update public.modules set
  description = 'Constructor de cuestionarios de debida diligencia: secciones, preguntas, puntajes, reglas condicionales y versiones inmutables.',
  version = '0.1.0', availability = 'available', icon = 'clipboard', route = 'cuestionarios',
  permissions = array['questionnaires.view','questionnaires.create','questionnaires.edit','questionnaires.delete','questionnaires.approve']
 where key = 'questionnaires';

-- 3. Tablas ------------------------------------------------------------------------------------
create type public.questionnaire_version_status as enum ('draft', 'published', 'archived');
create type public.question_type as enum (
  'short_text', 'long_text', 'single_choice', 'multiple_choice', 'dropdown', 'yes_no',
  'number', 'date', 'email', 'file', 'shareholders_table', 'representatives_table');
create type public.assessment_status as enum ('in_progress', 'submitted');

create table public.questionnaires (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 3 and 150),
  description      text check (char_length(description) <= 1000),
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id)
);
create unique index questionnaires_name_uq on public.questionnaires (organization_id, lower(btrim(name)));
create index questionnaires_created_by_idx on public.questionnaires (created_by);
create trigger questionnaires_set_updated_at before update on public.questionnaires
  for each row execute function public.set_updated_at();

-- Tipos de tercero a los que aplica (sin filas = todos).
create table public.questionnaire_third_party_types (
  questionnaire_id uuid not null,
  type_id          uuid not null,
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  primary key (questionnaire_id, type_id),
  foreign key (questionnaire_id, organization_id) references public.questionnaires (id, organization_id) on delete cascade,
  foreign key (type_id, organization_id) references public.third_party_types (id, organization_id) on delete cascade
);
create index questionnaire_types_type_idx on public.questionnaire_third_party_types (type_id, organization_id);
create index questionnaire_types_org_idx on public.questionnaire_third_party_types (organization_id);

create table public.questionnaire_versions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  questionnaire_id uuid not null,
  version_number   integer not null check (version_number >= 1),
  status           public.questionnaire_version_status not null default 'draft',
  change_notes     text check (char_length(change_notes) <= 1000),
  published_at     timestamptz,
  published_by     uuid references public.profiles (id) on delete set null,
  archived_at      timestamptz,
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (questionnaire_id, version_number),
  foreign key (questionnaire_id, organization_id) references public.questionnaires (id, organization_id) on delete cascade
);
-- Un solo borrador y una sola versión publicada por cuestionario.
create unique index questionnaire_versions_one_draft on public.questionnaire_versions (questionnaire_id) where status = 'draft';
create unique index questionnaire_versions_one_published on public.questionnaire_versions (questionnaire_id) where status = 'published';
create index questionnaire_versions_org_idx on public.questionnaire_versions (organization_id);
create index questionnaire_versions_created_by_idx on public.questionnaire_versions (created_by);
create index questionnaire_versions_published_by_idx on public.questionnaire_versions (published_by);

create table public.questionnaire_sections (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  version_id       uuid not null,
  title            text not null check (char_length(btrim(title)) between 2 and 150),
  description      text check (char_length(description) <= 1000),
  position         integer not null default 0 check (position >= 0),
  unique (id, version_id),
  foreign key (version_id, organization_id) references public.questionnaire_versions (id, organization_id) on delete cascade
);
create index questionnaire_sections_version_idx on public.questionnaire_sections (version_id, position);
create index questionnaire_sections_org_idx on public.questionnaire_sections (organization_id);

create table public.questionnaire_questions (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id) on delete cascade,
  version_id          uuid not null,
  section_id          uuid not null,
  type                public.question_type not null,
  title               text not null check (char_length(btrim(title)) between 3 and 300),
  description         text check (char_length(description) <= 1000),
  required            boolean not null default false,
  position            integer not null default 0 check (position >= 0),
  category            text check (char_length(category) <= 80),
  is_scored           boolean not null default false,
  weight              numeric(6, 2) not null default 1 check (weight >= 0 and weight <= 100),
  validation          jsonb not null default '{}'::jsonb check (jsonb_typeof(validation) = 'object'),
  requires_document   boolean not null default false,
  document_hint       text check (char_length(document_hint) <= 300),
  visible_if_question_id uuid,
  visible_if_operator text check (visible_if_operator in ('equals', 'not_equals', 'in', 'not_in', 'gt', 'lt', 'answered', 'not_answered')),
  visible_if_value    jsonb,
  unique (id, version_id),
  foreign key (version_id, organization_id) references public.questionnaire_versions (id, organization_id) on delete cascade,
  foreign key (section_id, version_id) references public.questionnaire_sections (id, version_id) on delete cascade,
  foreign key (visible_if_question_id, version_id) references public.questionnaire_questions (id, version_id),
  check ((visible_if_question_id is null) = (visible_if_operator is null)),
  check (visible_if_question_id is distinct from id),
  -- Solo las preguntas de opciones, sí/no y numéricas pueden calificarse.
  check (not is_scored or type in ('single_choice', 'multiple_choice', 'dropdown', 'yes_no'))
);
create index questionnaire_questions_section_idx on public.questionnaire_questions (section_id, version_id, position);
create index questionnaire_questions_version_idx on public.questionnaire_questions (version_id, organization_id);
create index questionnaire_questions_cond_idx on public.questionnaire_questions (visible_if_question_id, version_id);
create index questionnaire_questions_org_idx on public.questionnaire_questions (organization_id);

create table public.questionnaire_options (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  version_id        uuid not null,
  question_id       uuid not null,
  label             text not null check (char_length(btrim(label)) between 1 and 200),
  value             text not null check (value ~ '^[a-z0-9_]{1,60}$'),
  position          integer not null default 0 check (position >= 0),
  risk_score        numeric(6, 2) not null default 0 check (risk_score >= 0 and risk_score <= 100),
  is_critical       boolean not null default false,
  requires_document boolean not null default false,
  unique (question_id, value),
  foreign key (question_id, version_id) references public.questionnaire_questions (id, version_id) on delete cascade,
  foreign key (version_id, organization_id) references public.questionnaire_versions (id, organization_id) on delete cascade
);
create index questionnaire_options_question_idx on public.questionnaire_options (question_id, version_id, position);
create index questionnaire_options_version_idx on public.questionnaire_options (version_id, organization_id);
create index questionnaire_options_org_idx on public.questionnaire_options (organization_id);

-- 4. Evaluaciones: conservan la versión con la que se crearon -------------------------------------
alter table public.documents add constraint documents_id_org_key unique (id, organization_id);

create table public.questionnaire_assessments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  third_party_id   uuid not null,
  questionnaire_id uuid not null,
  version_id       uuid not null,
  status           public.assessment_status not null default 'in_progress',
  submitted_at     timestamptz,
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (id, version_id),
  foreign key (third_party_id, organization_id) references public.third_parties (id, organization_id) on delete cascade,
  foreign key (questionnaire_id, organization_id) references public.questionnaires (id, organization_id),
  -- Sin ON DELETE: una versión con evaluaciones no se puede borrar.
  foreign key (version_id, organization_id) references public.questionnaire_versions (id, organization_id)
);
create index questionnaire_assessments_tp_idx on public.questionnaire_assessments (third_party_id, organization_id);
create index questionnaire_assessments_version_idx on public.questionnaire_assessments (version_id, organization_id);
create index questionnaire_assessments_q_idx on public.questionnaire_assessments (questionnaire_id, organization_id);
create index questionnaire_assessments_created_by_idx on public.questionnaire_assessments (created_by);
create trigger questionnaire_assessments_set_updated_at before update on public.questionnaire_assessments
  for each row execute function public.set_updated_at();

create table public.questionnaire_answers (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  assessment_id    uuid not null,
  version_id       uuid not null,
  question_id      uuid not null,
  value            jsonb,
  document_id      uuid,
  updated_at       timestamptz not null default now(),
  unique (assessment_id, question_id),
  -- La pregunta debe pertenecer a la MISMA versión de la evaluación.
  foreign key (assessment_id, version_id) references public.questionnaire_assessments (id, version_id) on delete cascade,
  foreign key (question_id, version_id) references public.questionnaire_questions (id, version_id),
  foreign key (document_id, organization_id) references public.documents (id, organization_id) on delete set null (document_id)
);
create index questionnaire_answers_assessment_idx on public.questionnaire_answers (assessment_id, version_id);
create index questionnaire_answers_question_idx on public.questionnaire_answers (question_id, version_id);
create index questionnaire_answers_document_idx on public.questionnaire_answers (document_id, organization_id);
create index questionnaire_answers_org_idx on public.questionnaire_answers (organization_id);
create trigger questionnaire_answers_set_updated_at before update on public.questionnaire_answers
  for each row execute function public.set_updated_at();

-- 5. Guardas ------------------------------------------------------------------------------------
-- 5.1 Contenido: solo editable mientras la versión es borrador (y por quien puede editar).
create or replace function public.guard_questionnaire_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.questionnaire_version_status;
  v_org uuid := coalesce(new.organization_id, old.organization_id);
  v_version uuid := coalesce(new.version_id, old.version_id);
begin
  if tg_table_name = 'questionnaire_sections' or tg_table_name = 'questionnaire_questions'
     or tg_table_name = 'questionnaire_options' then
    select v.status into v_status from public.questionnaire_versions v where v.id = v_version;
    -- Versión inexistente: borrado en cascada de la versión o de la empresa.
    if v_status is null then
      return coalesce(new, old);
    end if;
    if v_status <> 'draft' then
      raise exception 'La versión % está %: su contenido es inmutable. Cree una nueva versión para editarla.',
        (select version_number from public.questionnaire_versions where id = v_version),
        case v_status when 'published' then 'publicada' else 'archivada' end
        using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger questionnaire_sections_guard before insert or update or delete on public.questionnaire_sections
  for each row execute function public.guard_questionnaire_content();
create trigger questionnaire_questions_guard before insert or update or delete on public.questionnaire_questions
  for each row execute function public.guard_questionnaire_content();
create trigger questionnaire_options_guard before insert or update or delete on public.questionnaire_options
  for each row execute function public.guard_questionnaire_content();

-- La opción solo es válida en preguntas con opciones.
create or replace function public.validate_questionnaire_option()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_type public.question_type;
begin
  select q.type into v_type from public.questionnaire_questions q
   where q.id = new.question_id and q.version_id = new.version_id;
  if v_type not in ('single_choice', 'multiple_choice', 'dropdown', 'yes_no') then
    raise exception 'Este tipo de pregunta no admite opciones de respuesta' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger questionnaire_options_validate before insert or update on public.questionnaire_options
  for each row execute function public.validate_questionnaire_option();

-- 5.2 Versiones: transiciones, publicación validada y borrado.
-- Problemas que impiden publicar una versión (vacío = se puede publicar).
create or replace function public.questionnaire_version_problems(p_version uuid)
returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  problems text[] := '{}';
  r record;
begin
  if not exists (select 1 from public.questionnaire_questions where version_id = p_version) then
    problems := problems || 'El cuestionario no tiene preguntas.'::text;
  end if;
  if exists (select 1 from public.questionnaire_sections s where s.version_id = p_version
             and not exists (select 1 from public.questionnaire_questions q where q.section_id = s.id and q.version_id = p_version)) then
    problems := problems || 'Hay secciones sin preguntas.'::text;
  end if;
  for r in
    select q.title, q.type, q.is_scored,
           (select count(*) from public.questionnaire_options o where o.question_id = q.id and o.version_id = p_version) as n
    from public.questionnaire_questions q where q.version_id = p_version
  loop
    if r.type in ('single_choice', 'multiple_choice', 'dropdown') and r.n < 2 then
      problems := problems || format('«%s» necesita al menos 2 opciones.', r.title);
    elsif r.type = 'yes_no' and r.n <> 2 then
      problems := problems || format('«%s» (sí/no) necesita exactamente 2 opciones.', r.title);
    end if;
  end loop;
  -- Una pregunta condicional debe depender de una pregunta ANTERIOR (sin ciclos).
  for r in
    select q.title from public.questionnaire_questions q
    join public.questionnaire_sections qs on qs.id = q.section_id and qs.version_id = q.version_id
    join public.questionnaire_questions src on src.id = q.visible_if_question_id and src.version_id = q.version_id
    join public.questionnaire_sections ss on ss.id = src.section_id and ss.version_id = src.version_id
    where q.version_id = p_version
      and (ss.position, src.position) >= (qs.position, q.position)
  loop
    problems := problems || format('«%s» depende de una pregunta que no la precede.', r.title);
  end loop;
  return problems;
end;
$$;

create or replace function public.guard_questionnaire_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  problems text[];
  v_user uuid := (select auth.uid());
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' and exists (select 1 from public.organizations o where o.id = old.organization_id) then
      raise exception 'Las versiones publicadas o archivadas no se eliminan: archive el cuestionario' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if v_user is not null and new.status <> 'draft' then
      raise exception 'Una versión nueva siempre nace como borrador' using errcode = '42501';
    end if;
    return new;
  end if;

  -- UPDATE
  if new.questionnaire_id <> old.questionnaire_id or new.organization_id <> old.organization_id
     or new.version_number <> old.version_number then
    raise exception 'No se puede cambiar la identidad de una versión' using errcode = '42501';
  end if;
  if old.status <> 'draft' then
    if not (old.status = 'published' and new.status = 'archived') then
      raise exception 'Una versión % es inmutable' , case old.status when 'published' then 'publicada' else 'archivada' end
        using errcode = '42501';
    end if;
    if new.change_notes is distinct from old.change_notes then
      raise exception 'Las notas de una versión publicada no se modifican' using errcode = '42501';
    end if;
    if v_user is not null and not public.has_org_permission(new.organization_id, 'questionnaires.approve') then
      raise exception 'Archivar requiere el permiso de aprobar cuestionarios' using errcode = '42501';
    end if;
    new.archived_at := now();
    return new;
  end if;
  if new.status = 'archived' then
    raise exception 'Un borrador no se archiva: elimínelo o publíquelo' using errcode = '42501';
  end if;
  if new.status = 'published' then
    if v_user is not null and not public.has_org_permission(new.organization_id, 'questionnaires.approve') then
      raise exception 'Publicar requiere el permiso de aprobar cuestionarios' using errcode = '42501';
    end if;
    problems := public.questionnaire_version_problems(new.id);
    if array_length(problems, 1) > 0 then
      raise exception 'No se puede publicar: %', array_to_string(problems, ' ') using errcode = 'P0001';
    end if;
    -- La versión publicada anterior pasa a archivada (se conserva para las evaluaciones existentes).
    update public.questionnaire_versions set status = 'archived'
     where questionnaire_id = new.questionnaire_id and status = 'published' and id <> new.id;
    new.published_at := now();
    new.published_by := v_user;
  end if;
  return new;
end;
$$;
create trigger questionnaire_versions_guard before insert or update or delete on public.questionnaire_versions
  for each row execute function public.guard_questionnaire_version();

-- 5.3 Evaluaciones: solo sobre versiones publicadas; respuestas bloqueadas al enviar.
create or replace function public.guard_questionnaire_assessment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.questionnaire_version_status;
  v_q uuid;
begin
  if tg_op = 'INSERT' then
    select v.status, v.questionnaire_id into v_status, v_q
      from public.questionnaire_versions v where v.id = new.version_id;
    if v_status is distinct from 'published' then
      raise exception 'Solo se puede evaluar con una versión publicada' using errcode = 'P0001';
    end if;
    if v_q <> new.questionnaire_id then
      raise exception 'La versión no pertenece al cuestionario' using errcode = 'P0001';
    end if;
    new.status := 'in_progress';
    new.submitted_at := null;
    return new;
  end if;
  if new.version_id <> old.version_id or new.questionnaire_id <> old.questionnaire_id
     or new.third_party_id <> old.third_party_id then
    raise exception 'La evaluación conserva la versión y el tercero con los que se creó' using errcode = '42501';
  end if;
  if old.status = 'submitted' then
    raise exception 'La evaluación ya fue enviada' using errcode = '42501';
  end if;
  if new.status = 'submitted' then new.submitted_at := now(); end if;
  return new;
end;
$$;
create trigger questionnaire_assessments_guard before insert or update on public.questionnaire_assessments
  for each row execute function public.guard_questionnaire_assessment();

create or replace function public.guard_questionnaire_answer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.assessment_status;
begin
  select a.status into v_status from public.questionnaire_assessments a
   where a.id = coalesce(new.assessment_id, old.assessment_id);
  if v_status = 'submitted' then
    raise exception 'La evaluación ya fue enviada: sus respuestas no se modifican' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger questionnaire_answers_guard before insert or update or delete on public.questionnaire_answers
  for each row execute function public.guard_questionnaire_answer();

-- 6. Operaciones atómicas -------------------------------------------------------------------------
-- Reemplaza las opciones de una pregunta del borrador (SECURITY INVOKER: rige RLS y las guardas).
create or replace function public.replace_question_options(p_question uuid, p_options jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  q record;
  o jsonb;
  i int := 0;
begin
  select id, organization_id, version_id into q from public.questionnaire_questions where id = p_question;
  if not found then raise exception 'La pregunta no existe' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_options) <> 'array' then raise exception 'Opciones no válidas' using errcode = 'P0001'; end if;
  delete from public.questionnaire_options where question_id = q.id and version_id = q.version_id;
  for o in select * from jsonb_array_elements(p_options) loop
    i := i + 1;
    insert into public.questionnaire_options
      (organization_id, version_id, question_id, label, value, position, risk_score, is_critical, requires_document)
    values (q.organization_id, q.version_id, q.id, o ->> 'label', o ->> 'value', i,
            coalesce((o ->> 'risk_score')::numeric, 0), coalesce((o ->> 'is_critical')::boolean, false),
            coalesce((o ->> 'requires_document')::boolean, false));
  end loop;
end;
$$;

-- Reordena secciones o preguntas de un borrador según el orden de la lista.
create or replace function public.reorder_questionnaire_items(p_kind text, p_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_kind = 'section' then
    update public.questionnaire_sections s set position = x.ord
      from unnest(p_ids) with ordinality as x(id, ord) where s.id = x.id;
  elsif p_kind = 'question' then
    update public.questionnaire_questions q set position = x.ord
      from unnest(p_ids) with ordinality as x(id, ord) where q.id = x.id;
  else
    raise exception 'Tipo de elemento no válido' using errcode = 'P0001';
  end if;
end;
$$;

-- Crea un borrador copiando el contenido de otra versión (nueva versión o duplicado).
create or replace function public.clone_questionnaire_version(p_source uuid, p_target_questionnaire uuid, p_notes text default null)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  src public.questionnaire_versions;
  v_new uuid;
  v_num int;
  sec record;
  qst record;
  v_sec_map jsonb := '{}';
  v_q_map jsonb := '{}';
  v_id uuid;
begin
  select * into src from public.questionnaire_versions where id = p_source;
  if not found then raise exception 'La versión no existe' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.questionnaires where id = p_target_questionnaire and organization_id = src.organization_id) then
    raise exception 'El cuestionario de destino no existe' using errcode = 'P0001';
  end if;
  select coalesce(max(version_number), 0) + 1 into v_num
    from public.questionnaire_versions where questionnaire_id = p_target_questionnaire;
  insert into public.questionnaire_versions (organization_id, questionnaire_id, version_number, change_notes)
    values (src.organization_id, p_target_questionnaire, v_num, p_notes) returning id into v_new;

  for sec in select * from public.questionnaire_sections where version_id = p_source order by position loop
    insert into public.questionnaire_sections (organization_id, version_id, title, description, position)
      values (sec.organization_id, v_new, sec.title, sec.description, sec.position) returning id into v_id;
    v_sec_map := v_sec_map || jsonb_build_object(sec.id::text, v_id);
  end loop;
  -- Preguntas sin condición primero; luego se enlazan las condiciones con los nuevos identificadores.
  for qst in select * from public.questionnaire_questions where version_id = p_source order by position loop
    insert into public.questionnaire_questions
      (organization_id, version_id, section_id, type, title, description, required, position, category, is_scored,
       weight, validation, requires_document, document_hint)
    values (qst.organization_id, v_new, (v_sec_map ->> qst.section_id::text)::uuid, qst.type, qst.title,
            qst.description, qst.required, qst.position, qst.category, qst.is_scored, qst.weight, qst.validation,
            qst.requires_document, qst.document_hint) returning id into v_id;
    v_q_map := v_q_map || jsonb_build_object(qst.id::text, v_id);
  end loop;
  for qst in select * from public.questionnaire_questions where version_id = p_source and visible_if_question_id is not null loop
    update public.questionnaire_questions set
      visible_if_question_id = (v_q_map ->> qst.visible_if_question_id::text)::uuid,
      visible_if_operator = qst.visible_if_operator, visible_if_value = qst.visible_if_value
     where id = (v_q_map ->> qst.id::text)::uuid and version_id = v_new;
  end loop;
  insert into public.questionnaire_options
    (organization_id, version_id, question_id, label, value, position, risk_score, is_critical, requires_document)
  select o.organization_id, v_new, (v_q_map ->> o.question_id::text)::uuid, o.label, o.value, o.position,
         o.risk_score, o.is_critical, o.requires_document
    from public.questionnaire_options o where o.version_id = p_source;
  return v_new;
end;
$$;

-- 7. RLS ------------------------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['questionnaires', 'questionnaire_third_party_types', 'questionnaire_versions',
    'questionnaire_sections', 'questionnaire_questions', 'questionnaire_options',
    'questionnaire_assessments', 'questionnaire_answers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy %I on public.%I for select to authenticated
      using (public.module_enabled(organization_id, 'questionnaires')
             and public.has_org_permission(organization_id, 'questionnaires.view'))$p$, t || '_select', t);
  end loop;
end $$;

create policy questionnaires_insert on public.questionnaires for insert to authenticated
  with check (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'questionnaires.create'));
create policy questionnaires_update on public.questionnaires for update to authenticated
  using (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'questionnaires.edit'))
  with check (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'questionnaires.edit'));
create policy questionnaires_delete on public.questionnaires for delete to authenticated
  using (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'questionnaires.delete'));

create policy qtypes_write on public.questionnaire_third_party_types for all to authenticated
  using (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'questionnaires.edit'))
  with check (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'questionnaires.edit'));

-- Versiones: crear borrador (edit), cambiar estado (la guarda exige approve), borrar borradores (delete).
create policy qversions_insert on public.questionnaire_versions for insert to authenticated
  with check (public.module_enabled(organization_id, 'questionnaires')
              and (public.has_org_permission(organization_id, 'questionnaires.create')
                   or public.has_org_permission(organization_id, 'questionnaires.edit')));
create policy qversions_update on public.questionnaire_versions for update to authenticated
  using (public.module_enabled(organization_id, 'questionnaires')
         and (public.has_org_permission(organization_id, 'questionnaires.edit') or public.has_org_permission(organization_id, 'questionnaires.approve')))
  with check (public.module_enabled(organization_id, 'questionnaires')
         and (public.has_org_permission(organization_id, 'questionnaires.edit') or public.has_org_permission(organization_id, 'questionnaires.approve')));
create policy qversions_delete on public.questionnaire_versions for delete to authenticated
  using (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'questionnaires.delete'));

do $$
declare
  t text;
begin
  foreach t in array array['questionnaire_sections', 'questionnaire_questions', 'questionnaire_options'] loop
    execute format($p$create policy %I on public.%I for all to authenticated
      using (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'questionnaires.edit'))
      with check (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'questionnaires.edit'))$p$,
      t || '_write', t);
  end loop;
end $$;

-- Evaluaciones y respuestas: quien evalúa terceros.
create policy qassessments_insert on public.questionnaire_assessments for insert to authenticated
  with check (public.module_enabled(organization_id, 'questionnaires') and public.module_enabled(organization_id, 'third_party_dd')
              and public.has_org_permission(organization_id, 'third_parties.evaluate'));
create policy qassessments_update on public.questionnaire_assessments for update to authenticated
  using (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'third_parties.evaluate'))
  with check (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'third_parties.evaluate'));
create policy qanswers_write on public.questionnaire_answers for all to authenticated
  using (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'third_parties.evaluate'))
  with check (public.module_enabled(organization_id, 'questionnaires') and public.has_org_permission(organization_id, 'third_parties.evaluate'));

-- 8. Auditoría ------------------------------------------------------------------------------------
create trigger audit_questionnaires after insert or update or delete on public.questionnaires
  for each row execute function public.audit_row_change();
create trigger audit_questionnaire_versions after insert or update or delete on public.questionnaire_versions
  for each row execute function public.audit_row_change();
create trigger audit_questionnaire_sections after insert or update or delete on public.questionnaire_sections
  for each row execute function public.audit_row_change();
create trigger audit_questionnaire_questions after insert or update or delete on public.questionnaire_questions
  for each row execute function public.audit_row_change();
create trigger audit_questionnaire_assessments after insert or update or delete on public.questionnaire_assessments
  for each row execute function public.audit_row_change();

-- 9. Permisos de ejecución ------------------------------------------------------------------------
revoke execute on function
  public.guard_questionnaire_content(), public.validate_questionnaire_option(), public.guard_questionnaire_version(),
  public.guard_questionnaire_assessment(), public.guard_questionnaire_answer()
  from public, anon, authenticated;
revoke execute on function
  public.questionnaire_version_problems(uuid), public.replace_question_options(uuid, jsonb),
  public.reorder_questionnaire_items(text, uuid[]), public.clone_questionnaire_version(uuid, uuid, text)
  from public, anon;
grant execute on function
  public.questionnaire_version_problems(uuid), public.replace_question_options(uuid, jsonb),
  public.reorder_questionnaire_items(text, uuid[]), public.clone_questionnaire_version(uuid, uuid, text)
  to authenticated;
