import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import { DEFAULT_CONFIG, type RiskConfig } from "./config";

export const asConfig = (json: Json): RiskConfig => json as unknown as RiskConfig;

/** Versiones de la metodología de la empresa (la más reciente primero). */
export async function listMethodologyVersions(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("risk_methodology_versions")
    .select("*")
    .eq("organization_id", organizationId)
    .order("version_number", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function getPublishedMethodology(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("risk_methodology_versions")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  return data;
}

export { DEFAULT_CONFIG };

/** Resultados recientes y evaluaciones en curso de la empresa. */
export async function getRiskOverview(organizationId: string) {
  const supabase = await createClient();
  const [results, open, tps] = await Promise.all([
    supabase
      .from("risk_results")
      .select(
        "id, assessment_id, third_party_id, auto_score, auto_level, approved_level, adjusted, approved_at, created_at, config_snapshot",
      )
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("questionnaire_assessments")
      .select("id, third_party_id, questionnaire_id, created_at")
      .eq("organization_id", organizationId)
      .eq("status", "in_progress")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("third_parties").select("id, name").eq("organization_id", organizationId),
  ]);
  for (const r of [results, open, tps]) if (r.error) throw r.error;
  return {
    results: results.data ?? [],
    inProgress: open.data ?? [],
    thirdPartyName: new Map((tps.data ?? []).map((t) => [t.id, t.name])),
  };
}

/** Terceros y cuestionarios publicados disponibles para iniciar una evaluación. */
export async function getStartOptions(organizationId: string) {
  const supabase = await createClient();
  const [tps, qs, vs, links] = await Promise.all([
    supabase
      .from("third_parties")
      .select("id, name, type_id, status")
      .eq("organization_id", organizationId)
      .neq("status", "inactive")
      .order("name"),
    supabase.from("questionnaires").select("id, name").eq("organization_id", organizationId),
    supabase
      .from("questionnaire_versions")
      .select("questionnaire_id, version_number")
      .eq("organization_id", organizationId)
      .eq("status", "published"),
    supabase
      .from("questionnaire_third_party_types")
      .select("questionnaire_id, type_id")
      .eq("organization_id", organizationId),
  ]);
  for (const r of [tps, qs, vs, links]) if (r.error) throw r.error;
  const published = new Map((vs.data ?? []).map((v) => [v.questionnaire_id, v.version_number]));
  return {
    thirdParties: tps.data ?? [],
    questionnaires: (qs.data ?? [])
      .filter((q) => published.has(q.id))
      .map((q) => ({
        ...q,
        version: published.get(q.id) ?? 0,
        typeIds: (links.data ?? [])
          .filter((l) => l.questionnaire_id === q.id)
          .map((l) => l.type_id),
      })),
  };
}

/** Evaluación con su tercero, respuestas y resultado (todo de la empresa indicada). */
export async function getAssessment(organizationId: string, id: string) {
  const supabase = await createClient();
  const { data: assessment, error } = await supabase
    .from("questionnaire_assessments")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!assessment) return null;
  const [tp, q, v, answers, result] = await Promise.all([
    supabase
      .from("third_parties")
      .select("id, name, country, economic_activity, type_id")
      .eq("organization_id", organizationId)
      .eq("id", assessment.third_party_id)
      .single(),
    supabase
      .from("questionnaires")
      .select("name")
      .eq("organization_id", organizationId)
      .eq("id", assessment.questionnaire_id)
      .single(),
    supabase
      .from("questionnaire_versions")
      .select("version_number")
      .eq("organization_id", organizationId)
      .eq("id", assessment.version_id)
      .single(),
    supabase
      .from("questionnaire_answers")
      .select("question_id, value, not_applicable")
      .eq("organization_id", organizationId)
      .eq("assessment_id", id),
    supabase
      .from("risk_results")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("assessment_id", id)
      .maybeSingle(),
  ]);
  for (const r of [tp, q, v, answers, result]) if (r.error) throw r.error;
  const { data: type } = await supabase
    .from("third_party_types")
    .select("key, name")
    .eq("organization_id", organizationId)
    .eq("id", tp.data!.type_id)
    .single();
  return {
    assessment,
    thirdParty: { ...tp.data!, typeKey: type?.key ?? null },
    questionnaireName: q.data!.name,
    versionNumber: v.data!.version_number,
    answers: answers.data ?? [],
    result: result.data,
  };
}
