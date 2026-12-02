import "server-only";
import { createClient } from "@/lib/supabase/server";
import { toDefinition } from "./mapping";

/** Cuestionarios de la empresa con sus versiones (el estado visible se deduce de ellas). */
export async function listQuestionnaires(organizationId: string) {
  const supabase = await createClient();
  const [
    { data: questionnaires, error },
    { data: versions, error: vError },
    { data: links, error: lError },
  ] = await Promise.all([
    supabase.from("questionnaires").select("*").eq("organization_id", organizationId).order("name"),
    supabase
      .from("questionnaire_versions")
      .select("id, questionnaire_id, version_number, status, published_at, archived_at")
      .eq("organization_id", organizationId),
    supabase
      .from("questionnaire_third_party_types")
      .select("questionnaire_id, type_id")
      .eq("organization_id", organizationId),
  ]);
  if (error) throw error;
  if (vError) throw vError;
  if (lError) throw lError;
  return (questionnaires ?? []).map((q) => {
    const own = (versions ?? []).filter((v) => v.questionnaire_id === q.id);
    return {
      ...q,
      versions: own.sort((a, b) => b.version_number - a.version_number),
      status: questionnaireStatus(own.map((v) => v.status)),
      typeIds: (links ?? []).filter((l) => l.questionnaire_id === q.id).map((l) => l.type_id),
    };
  });
}
export type QuestionnaireListItem = Awaited<ReturnType<typeof listQuestionnaires>>[number];

/** Borrador (sin versión publicada), publicado (hay una versión vigente) o archivado. */
export function questionnaireStatus(
  statuses: ("draft" | "published" | "archived")[],
): "draft" | "published" | "archived" {
  if (statuses.includes("published")) return "published";
  if (statuses.includes("archived") && !statuses.includes("draft")) return "archived";
  if (statuses.includes("archived")) return "draft";
  return "draft";
}

export async function getQuestionnaire(organizationId: string, id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("questionnaires")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [{ data: versions, error: vError }, { data: links, error: lError }] = await Promise.all([
    supabase
      .from("questionnaire_versions")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("questionnaire_id", id)
      .order("version_number", { ascending: false }),
    supabase
      .from("questionnaire_third_party_types")
      .select("type_id")
      .eq("organization_id", organizationId)
      .eq("questionnaire_id", id),
  ]);
  if (vError) throw vError;
  if (lError) throw lError;
  return { ...data, versions: versions ?? [], typeIds: (links ?? []).map((l) => l.type_id) };
}

/** Contenido completo de UNA versión de la empresa (nunca de otra). */
export async function getVersionDefinition(organizationId: string, versionId: string) {
  const supabase = await createClient();
  const scope = <T extends { eq: (c: string, v: string) => T }>(q: T) =>
    q.eq("organization_id", organizationId).eq("version_id", versionId);
  const [sections, questions, options] = await Promise.all([
    scope(supabase.from("questionnaire_sections").select("*")).order("position"),
    scope(supabase.from("questionnaire_questions").select("*")).order("position"),
    scope(supabase.from("questionnaire_options").select("*")).order("position"),
  ]);
  for (const r of [sections, questions, options]) if (r.error) throw r.error;
  return {
    definition: toDefinition(sections.data ?? [], questions.data ?? [], options.data ?? []),
    problems: await versionProblems(versionId),
  };
}

async function versionProblems(versionId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("questionnaire_version_problems", {
    p_version: versionId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function listThirdPartyTypes(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_party_types")
    .select("id, name, is_active")
    .eq("organization_id", organizationId)
    .order("name");
  if (error) throw error;
  return data ?? [];
}
