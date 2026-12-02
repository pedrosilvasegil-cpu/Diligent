-- =============================================================================
-- 20261202001200_risk_engine.sql  (v0.8.0 · motor configurable de evaluación de riesgos)
--
--  · Metodología de riesgo POR EMPRESA y VERSIONADA (borrador → publicada → archivada):
--    niveles y umbrales, ponderaciones por categoría, factores (país, actividad, tipo de
--    tercero, hallazgos), reglas de escalamiento, política de no aplicables y de datos faltantes.
--  · Resultados de evaluación inmutables que conservan la metodología (reglas, puntajes y
--    parámetros) y el detalle explicativo. El cálculo lo hace el servidor.
--  · Calificación final: el oficial de cumplimiento confirma o ajusta con justificación; se
--    conservan el resultado automático y el aprobado.
-- =============================================================================

-- 1. Permisos, roles y módulo ----------------------------------------------------------------
insert into public.permissions (key, description, module, action, assignable, sort_order) values
  ('risk.view',    'Ver la metodología y los resultados de riesgo',                     'risk', 'view',    true, 90),
  ('risk.edit',    'Editar el borrador de la metodología de riesgo',                    'risk', 'edit',    true, 92),
  ('risk.approve', 'Confirmar o ajustar la calificación final de riesgo',               'risk', 'approve', true, 95),
  ('risk.admin',   'Publicar y archivar versiones de la metodología de riesgo',         'risk', 'admin',   true, 97);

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
            'questionnaires.approve', 'risk.view', 'risk.edit', 'risk.approve', 'risk.admin']),
    ('analyst', 'Analista de cumplimiento', 'Opera la debida diligencia: registra, edita y evalúa terceros.',
      array['organization.view', 'org_structure.view', 'third_parties.view', 'third_parties.create',
            'third_parties.edit', 'third_parties.evaluate', 'third_parties.export',
            'documents.view', 'documents.create', 'documents.export', 'questionnaires.view', 'risk.view']),
    ('approver', 'Aprobador', 'Aprueba o rechaza terceros evaluados.',
      array['organization.view', 'org_structure.view', 'third_parties.view', 'third_parties.approve',
            'documents.view']),
    ('requester', 'Solicitante', 'Registra solicitudes de terceros y adjunta documentos.',
      array['organization.view', 'org_structure.view', 'third_parties.view', 'third_parties.create',
            'documents.view', 'documents.create']),
    ('viewer', 'Auditor / consulta', 'Solo lectura y exportación, incluida la auditoría.',
      array['organization.view', 'org_structure.view', 'members.view', 'roles.view', 'audit.view',
            'audit.export', 'third_parties.view', 'third_parties.export', 'documents.view',
            'documents.export', 'questionnaires.view', 'risk.view'])
  ) as t(key, name, description, permissions);
$$;

update public.roles r set permissions = d.permissions
from public.system_role_definitions() d
where r.is_system and r.key = d.key;

insert into public.modules (key, name, description, is_core, sort_order, icon, route, version, availability, dependencies, permissions) values
  ('risk_engine', 'Evaluación de riesgos',
   'Metodología de riesgo por empresa (niveles, ponderaciones, factores y reglas), cálculo explicable y ajuste justificado.',
   false, 25, 'activity', 'riesgo', '0.1.0', 'available', array['questionnaires'],
   array['risk.view','risk.edit','risk.approve','risk.admin']);

-- 2. Funciones puras de apoyo (nivel por puntaje) ---------------------------------------------------
-- Niveles: [{"key","name","min","map"}] en orden ascendente por "min".
create or replace function public.risk_level_for_score(config jsonb, score numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select l ->> 'key'
  from jsonb_array_elements(config -> 'levels') with ordinality as t(l, i)
  where (l ->> 'min')::numeric <= score
  order by i desc
  limit 1;
$$;

create or replace function public.risk_level_index(config jsonb, level text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select i::int - 1 from jsonb_array_elements(config -> 'levels') with ordinality as t(l, i) where l ->> 'key' = level;
$$;

-- Validación estructural mínima de la metodología (la validación completa, con mensajes, está en el servidor).
create or replace function public.risk_config_problems(config jsonb)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  problems text[] := '{}';
  prev numeric := null;
  l jsonb;
  seen text[] := '{}';
begin
  if jsonb_typeof(config) <> 'object' or jsonb_typeof(config -> 'levels') <> 'array' then
    return array['La metodología debe definir los niveles de riesgo.'];
  end if;
  if jsonb_array_length(config -> 'levels') not between 2 and 6 then
    problems := problems || 'Debe haber entre 2 y 6 niveles de riesgo.'::text;
  end if;
  for l in select * from jsonb_array_elements(config -> 'levels') loop
    if (l ->> 'key') !~ '^[a-z0-9_]{1,30}$' or coalesce(l ->> 'name', '') = '' then
      problems := problems || 'Cada nivel necesita clave y nombre.'::text;
      continue;
    end if;
    if (l ->> 'key') = any (seen) then problems := problems || 'Hay niveles repetidos.'::text; end if;
    seen := seen || (l ->> 'key');
    if (l ->> 'map') is null or (l ->> 'map') not in ('low', 'medium', 'high', 'critical') then
      problems := problems || 'Cada nivel debe equivaler a bajo, medio, alto o crítico.'::text;
    end if;
    if prev is null and (l ->> 'min')::numeric <> 0 then problems := problems || 'El primer nivel debe comenzar en 0.'::text; end if;
    if prev is not null and (l ->> 'min')::numeric <= prev then problems := problems || 'Los umbrales deben ser estrictamente crecientes.'::text; end if;
    if (l ->> 'min')::numeric < 0 or (l ->> 'min')::numeric >= 100 then problems := problems || 'Los umbrales deben estar entre 0 y 100.'::text; end if;
    prev := (l ->> 'min')::numeric;
  end loop;
  return problems;
exception when others then
  return array['La metodología tiene un formato no válido.'];
end;
$$;

-- 3. Versiones de la metodología -------------------------------------------------------------------
create table public.risk_methodology_versions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  version_number   integer not null check (version_number >= 1),
  status           public.questionnaire_version_status not null default 'draft',
  config           jsonb not null check (jsonb_typeof(config) = 'object'),
  change_notes     text check (char_length(change_notes) <= 1000),
  published_at     timestamptz,
  published_by     uuid references public.profiles (id) on delete set null,
  archived_at      timestamptz,
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, version_number)
);
create unique index risk_versions_one_draft on public.risk_methodology_versions (organization_id) where status = 'draft';
create unique index risk_versions_one_published on public.risk_methodology_versions (organization_id) where status = 'published';
create index risk_versions_created_by_idx on public.risk_methodology_versions (created_by);
create index risk_versions_published_by_idx on public.risk_methodology_versions (published_by);
create trigger risk_versions_set_updated_at before update on public.risk_methodology_versions
  for each row execute function public.set_updated_at();

create or replace function public.guard_risk_version()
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
      raise exception 'Las versiones publicadas o archivadas de la metodología no se eliminan' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if v_user is not null and new.status <> 'draft' then
      raise exception 'Una versión nueva siempre nace como borrador' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.organization_id <> old.organization_id or new.version_number <> old.version_number then
    raise exception 'No se puede cambiar la identidad de una versión' using errcode = '42501';
  end if;
  if old.status <> 'draft' then
    if not (old.status = 'published' and new.status = 'archived') or new.config is distinct from old.config
       or new.change_notes is distinct from old.change_notes then
      raise exception 'Una versión % de la metodología es inmutable',
        case old.status when 'published' then 'publicada' else 'archivada' end using errcode = '42501';
    end if;
    if v_user is not null and not public.has_org_permission(new.organization_id, 'risk.admin') then
      raise exception 'Archivar la metodología requiere el permiso de administrar riesgo' using errcode = '42501';
    end if;
    new.archived_at := now();
    return new;
  end if;
  if new.status = 'archived' then
    raise exception 'Un borrador no se archiva' using errcode = '42501';
  end if;
  if new.status = 'published' then
    if v_user is not null and not public.has_org_permission(new.organization_id, 'risk.admin') then
      raise exception 'Publicar la metodología requiere el permiso de administrar riesgo' using errcode = '42501';
    end if;
    problems := public.risk_config_problems(new.config);
    if array_length(problems, 1) > 0 then
      raise exception 'No se puede publicar: %', array_to_string(problems, ' ') using errcode = 'P0001';
    end if;
    update public.risk_methodology_versions set status = 'archived'
     where organization_id = new.organization_id and status = 'published' and id <> new.id;
    new.published_at := now();
    new.published_by := v_user;
  end if;
  return new;
end;
$$;
create trigger risk_versions_guard before insert or update or delete on public.risk_methodology_versions
  for each row execute function public.guard_risk_version();

-- 4. Evaluaciones: respuestas no aplicables y resultados --------------------------------------------
alter table public.questionnaire_answers add column not_applicable boolean not null default false;

create table public.risk_results (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations (id) on delete cascade,
  assessment_id            uuid not null,
  third_party_id           uuid not null,
  methodology_version_id   uuid not null,
  questionnaire_version_id uuid not null,
  config_snapshot          jsonb not null check (jsonb_typeof(config_snapshot) = 'object'),
  inputs                   jsonb not null check (jsonb_typeof(inputs) = 'object'),
  detail                   jsonb not null check (jsonb_typeof(detail) = 'object'),
  auto_score               numeric(5, 2) not null check (auto_score >= 0 and auto_score <= 100),
  auto_level               text not null,
  approved_level           text,
  adjusted                 boolean not null default false,
  adjustment_justification text check (char_length(adjustment_justification) <= 2000),
  approved_by              uuid references public.profiles (id) on delete set null,
  approved_at              timestamptz,
  created_by               uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at               timestamptz not null default now(),
  unique (id, organization_id),
  unique (assessment_id),
  foreign key (assessment_id, organization_id) references public.questionnaire_assessments (id, organization_id),
  foreign key (third_party_id, organization_id) references public.third_parties (id, organization_id) on delete cascade,
  foreign key (methodology_version_id, organization_id) references public.risk_methodology_versions (id, organization_id),
  check ((approved_level is null) = (approved_at is null)),
  check (not adjusted or char_length(btrim(coalesce(adjustment_justification, ''))) >= 20)
);
create index risk_results_tp_idx on public.risk_results (third_party_id, organization_id);
create index risk_results_methodology_idx on public.risk_results (methodology_version_id, organization_id);
create index risk_results_org_idx on public.risk_results (organization_id, created_at desc);
create index risk_results_created_by_idx on public.risk_results (created_by);
create index risk_results_approved_by_idx on public.risk_results (approved_by);

-- Integridad del resultado: la metodología usada debe ser la PUBLICADA y el snapshot debe ser idéntico a ella;
-- el nivel automático debe pertenecer a la metodología y no ser inferior al que corresponde al puntaje.
-- Después de creado solo cambia mediante approve_risk_result (con su justificación).
create or replace function public.guard_risk_result()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.risk_methodology_versions;
  a public.questionnaire_assessments;
  from_score text;
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.organizations o where o.id = old.organization_id) then
      raise exception 'Los resultados de riesgo no se eliminan' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    select * into v from public.risk_methodology_versions where id = new.methodology_version_id;
    if v.status is distinct from 'published' then
      raise exception 'Solo se evalúa con la versión publicada de la metodología' using errcode = 'P0001';
    end if;
    if new.config_snapshot is distinct from v.config then
      raise exception 'El resultado debe conservar exactamente la metodología utilizada' using errcode = 'P0001';
    end if;
    select * into a from public.questionnaire_assessments where id = new.assessment_id;
    if a.third_party_id <> new.third_party_id or a.version_id <> new.questionnaire_version_id then
      raise exception 'El resultado no corresponde a la evaluación indicada' using errcode = 'P0001';
    end if;
    from_score := public.risk_level_for_score(v.config, new.auto_score);
    if public.risk_level_index(v.config, new.auto_level) is null
       or public.risk_level_index(v.config, new.auto_level) < public.risk_level_index(v.config, from_score) then
      raise exception 'El nivel automático no es coherente con el puntaje y la metodología' using errcode = 'P0001';
    end if;
    new.approved_level := null; new.approved_at := null; new.approved_by := null;
    new.adjusted := false; new.adjustment_justification := null;
    return new;
  end if;
  -- UPDATE: solo desde approve_risk_result
  if coalesce(current_setting('app.risk_approval', true), '') <> '1' then
    raise exception 'Los resultados de riesgo solo cambian al confirmar o ajustar la calificación' using errcode = '42501';
  end if;
  if old.approved_at is not null then
    raise exception 'La calificación final ya fue aprobada' using errcode = '42501';
  end if;
  if new.auto_score is distinct from old.auto_score or new.auto_level is distinct from old.auto_level
     or new.config_snapshot is distinct from old.config_snapshot or new.inputs is distinct from old.inputs
     or new.detail is distinct from old.detail or new.assessment_id <> old.assessment_id then
    raise exception 'El resultado automático no se modifica' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger risk_results_guard before insert or update or delete on public.risk_results
  for each row execute function public.guard_risk_result();

-- El oficial de cumplimiento confirma o ajusta la calificación final.
-- Conserva el resultado automático; el ajuste exige justificación y registra una evaluación en el tercero.
create or replace function public.approve_risk_result(p_result uuid, p_level text, p_justification text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.risk_results;
  cfg jsonb;
  v_adjusted boolean;
  v_map text;
  v_validity int;
  v_name text;
  v_summary text;
begin
  select * into r from public.risk_results where id = p_result;
  if not found then raise exception 'El resultado no existe' using errcode = 'P0001'; end if;
  if not public.module_enabled(r.organization_id, 'risk_engine')
     or not public.has_org_permission(r.organization_id, 'risk.approve') then
    raise exception 'No tiene permiso para aprobar la calificación de riesgo' using errcode = '42501';
  end if;
  if r.approved_at is not null then raise exception 'La calificación final ya fue aprobada' using errcode = 'P0001'; end if;
  cfg := r.config_snapshot;
  if public.risk_level_index(cfg, p_level) is null then
    raise exception 'El nivel no pertenece a la metodología utilizada' using errcode = 'P0001';
  end if;
  v_adjusted := p_level <> r.auto_level;
  if v_adjusted and char_length(btrim(coalesce(p_justification, ''))) < 20 then
    raise exception 'Modificar la calificación requiere una justificación de al menos 20 caracteres' using errcode = 'P0001';
  end if;

  perform set_config('app.risk_approval', '1', true);
  update public.risk_results set approved_level = p_level, adjusted = v_adjusted,
         adjustment_justification = case when v_adjusted then btrim(p_justification) else null end,
         approved_by = (select auth.uid()), approved_at = now()
   where id = r.id;
  perform set_config('app.risk_approval', '', true);

  select l ->> 'map', l ->> 'name' into v_map, v_name
    from jsonb_array_elements(cfg -> 'levels') l where l ->> 'key' = p_level;
  v_validity := coalesce((cfg ->> 'validity_days')::int, 365);
  v_summary := format('Puntaje automático %s (%s). Calificación aprobada: %s.%s', r.auto_score,
    (select l ->> 'name' from jsonb_array_elements(cfg -> 'levels') l where l ->> 'key' = r.auto_level), v_name,
    case when v_adjusted then ' Ajuste justificado: ' || btrim(p_justification) else '' end);
  insert into public.third_party_evaluations (organization_id, third_party_id, risk_level, summary, valid_until)
  values (r.organization_id, r.third_party_id, v_map::public.risk_level, left(v_summary, 2000), current_date + v_validity);
end;
$$;

-- 5. RLS -----------------------------------------------------------------------------------------------
alter table public.risk_methodology_versions enable row level security;
alter table public.risk_results enable row level security;

create policy risk_versions_select on public.risk_methodology_versions for select to authenticated
  using (public.module_enabled(organization_id, 'risk_engine') and public.has_org_permission(organization_id, 'risk.view'));
create policy risk_versions_insert on public.risk_methodology_versions for insert to authenticated
  with check (public.module_enabled(organization_id, 'risk_engine') and public.has_org_permission(organization_id, 'risk.edit'));
create policy risk_versions_update on public.risk_methodology_versions for update to authenticated
  using (public.module_enabled(organization_id, 'risk_engine')
         and (public.has_org_permission(organization_id, 'risk.edit') or public.has_org_permission(organization_id, 'risk.admin')))
  with check (public.module_enabled(organization_id, 'risk_engine')
         and (public.has_org_permission(organization_id, 'risk.edit') or public.has_org_permission(organization_id, 'risk.admin')));
create policy risk_versions_delete on public.risk_methodology_versions for delete to authenticated
  using (public.module_enabled(organization_id, 'risk_engine') and public.has_org_permission(organization_id, 'risk.edit'));

create policy risk_results_select on public.risk_results for select to authenticated
  using (public.module_enabled(organization_id, 'risk_engine') and public.has_org_permission(organization_id, 'risk.view'));
create policy risk_results_insert on public.risk_results for insert to authenticated
  with check (public.module_enabled(organization_id, 'risk_engine') and public.module_enabled(organization_id, 'questionnaires')
              and public.has_org_permission(organization_id, 'third_parties.evaluate'));
-- Sin políticas de UPDATE/DELETE: los resultados solo cambian mediante approve_risk_result.

create trigger audit_risk_methodology_versions after insert or update or delete on public.risk_methodology_versions
  for each row execute function public.audit_row_change();
create trigger audit_risk_results after insert or update on public.risk_results
  for each row execute function public.audit_row_change();

-- 6. Permisos de ejecución -----------------------------------------------------------------------------
revoke execute on function public.guard_risk_version(), public.guard_risk_result() from public, anon, authenticated;
revoke execute on function
  public.risk_level_for_score(jsonb, numeric), public.risk_level_index(jsonb, text), public.risk_config_problems(jsonb),
  public.approve_risk_result(uuid, text, text)
  from public, anon;
grant execute on function
  public.risk_level_for_score(jsonb, numeric), public.risk_level_index(jsonb, text), public.risk_config_problems(jsonb),
  public.approve_risk_result(uuid, text, text)
  to authenticated;
