"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertModule, assertPermission, getOrgContext, type OrgContext } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import {
  buildConditionValue,
  buildValidation,
  notesSchema,
  parseOptions,
  questionnaireSchema,
  questionSchema,
  sectionSchema,
} from "./schemas";
import { isChoiceType, type Operator } from "./types";

const MODULE = "questionnaires";

async function guard(slug: string, permission: Parameters<typeof assertPermission>[1]) {
  const ctx = await getOrgContext(slug);
  assertModule(ctx, MODULE);
  assertPermission(ctx, permission);
  return ctx;
}

const uuid = z.uuid();
const none = z.object({});

function refresh(slug: string, questionnaireId?: string) {
  revalidatePath(`/empresa/${slug}/cuestionarios`);
  if (questionnaireId) revalidatePath(`/empresa/${slug}/cuestionarios/${questionnaireId}`);
}

/** El cuestionario debe ser de la empresa del espacio (además de RLS). */
async function requireQuestionnaire(ctx: OrgContext, id: string) {
  if (!uuid.safeParse(id).success) throw new AppError("El cuestionario no existe.", "NOT_FOUND");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("questionnaires")
    .select("id, name")
    .eq("organization_id", ctx.organization.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError("El cuestionario no existe.", "NOT_FOUND");
  return data;
}

/** La versión debe ser un BORRADOR de la empresa del espacio. */
async function requireDraft(ctx: OrgContext, versionId: string) {
  if (!uuid.safeParse(versionId).success) throw new AppError("La versión no existe.", "NOT_FOUND");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("questionnaire_versions")
    .select("id, questionnaire_id, status, version_number")
    .eq("organization_id", ctx.organization.id)
    .eq("id", versionId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError("La versión no existe.", "NOT_FOUND");
  if (data.status !== "draft") {
    throw new AppError(
      "La versión está publicada o archivada y no se puede editar. Cree una nueva versión.",
      "FORBIDDEN",
    );
  }
  return data;
}

async function setTypes(ctx: OrgContext, questionnaireId: string, typeIds: string[]) {
  const supabase = await createClient();
  const { error: delError } = await supabase
    .from("questionnaire_third_party_types")
    .delete()
    .eq("organization_id", ctx.organization.id)
    .eq("questionnaire_id", questionnaireId);
  if (delError) throw delError;
  if (typeIds.length > 0) {
    const { error } = await supabase.from("questionnaire_third_party_types").insert(
      typeIds.map((type_id) => ({
        questionnaire_id: questionnaireId,
        type_id,
        organization_id: ctx.organization.id,
      })),
    );
    if (error) throw error;
  }
}

const typeIdsOf = (formData: FormData) =>
  formData
    .getAll("typeIds")
    .map(String)
    .filter((v) => uuid.safeParse(v).success);

// Cuestionarios ----------------------------------------------------------------------------
export async function createQuestionnaire(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "questionnaires.create",
    questionnaireSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "questionnaires.create");
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("questionnaires")
        .insert({
          organization_id: ctx.organization.id,
          name: input.name,
          description: input.description ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;
      await setTypes(ctx, data.id, typeIdsOf(formData));
      const { data: version, error: vError } = await supabase
        .from("questionnaire_versions")
        .insert({
          organization_id: ctx.organization.id,
          questionnaire_id: data.id,
          version_number: 1,
        })
        .select("id")
        .single();
      if (vError) throw vError;
      const { error: sError } = await supabase.from("questionnaire_sections").insert({
        organization_id: ctx.organization.id,
        version_id: version.id,
        title: "Información general",
        position: 1,
      });
      if (sError) throw sError;
      refresh(slug);
      redirect(`/empresa/${slug}/cuestionarios/${data.id}`);
    },
  );
}

export async function updateQuestionnaire(
  slug: string,
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "questionnaires.update",
    questionnaireSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "questionnaires.edit");
      await requireQuestionnaire(ctx, id);
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("questionnaires")
        .update({ name: input.name, description: input.description ?? null })
        .eq("organization_id", ctx.organization.id)
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new AppError("No se pudo actualizar el cuestionario.", "FORBIDDEN");
      await setTypes(ctx, id, typeIdsOf(formData));
      refresh(slug, id);
    },
    "Cuestionario actualizado.",
  );
}

/** Duplica el cuestionario (última versión) como un cuestionario nuevo en borrador. */
export async function duplicateQuestionnaire(slug: string, id: string): Promise<FormState> {
  return runAction("questionnaires.duplicate", none, {}, async () => {
    const ctx = await guard(slug, "questionnaires.create");
    const source = await requireQuestionnaire(ctx, id);
    const supabase = await createClient();
    const { data: latest, error: lError } = await supabase
      .from("questionnaire_versions")
      .select("id")
      .eq("organization_id", ctx.organization.id)
      .eq("questionnaire_id", id)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lError) throw lError;
    if (!latest) throw new AppError("El cuestionario no tiene versiones.", "NOT_FOUND");
    const { data: existing } = await supabase
      .from("questionnaires")
      .select("name")
      .eq("organization_id", ctx.organization.id);
    const names = new Set((existing ?? []).map((q) => q.name.trim().toLowerCase()));
    let name = `Copia de ${source.name}`.slice(0, 150);
    for (let n = 2; names.has(name.toLowerCase()); n++)
      name = `Copia de ${source.name}`.slice(0, 140) + ` (${n})`;
    const { data: copy, error } = await supabase
      .from("questionnaires")
      .insert({ organization_id: ctx.organization.id, name })
      .select("id")
      .single();
    if (error) throw error;
    const { error: cError } = await supabase.rpc("clone_questionnaire_version", {
      p_source: latest.id,
      p_target_questionnaire: copy.id,
      p_notes: `Duplicado de «${source.name}»`,
    });
    if (cError) throw cError;
    const { data: types } = await supabase
      .from("questionnaire_third_party_types")
      .select("type_id")
      .eq("organization_id", ctx.organization.id)
      .eq("questionnaire_id", id);
    await setTypes(
      ctx,
      copy.id,
      (types ?? []).map((t) => t.type_id),
    );
    refresh(slug);
    redirect(`/empresa/${slug}/cuestionarios/${copy.id}`);
  });
}

export async function deleteQuestionnaire(slug: string, id: string): Promise<FormState> {
  return runAction("questionnaires.delete", none, {}, async () => {
    const ctx = await guard(slug, "questionnaires.delete");
    await requireQuestionnaire(ctx, id);
    const supabase = await createClient();
    const { error } = await supabase
      .from("questionnaires")
      .delete()
      .eq("organization_id", ctx.organization.id)
      .eq("id", id);
    if (error) throw error;
    refresh(slug);
    redirect(`/empresa/${slug}/cuestionarios`);
  });
}

// Versiones --------------------------------------------------------------------------------
/** Crea el borrador de una nueva versión copiando la última. */
export async function createDraftVersion(
  slug: string,
  questionnaireId: string,
): Promise<FormState> {
  return runAction(
    "questionnaires.newVersion",
    none,
    {},
    async () => {
      const ctx = await guard(slug, "questionnaires.edit");
      await requireQuestionnaire(ctx, questionnaireId);
      const supabase = await createClient();
      const { data: versions, error } = await supabase
        .from("questionnaire_versions")
        .select("id, status, version_number")
        .eq("organization_id", ctx.organization.id)
        .eq("questionnaire_id", questionnaireId)
        .order("version_number", { ascending: false });
      if (error) throw error;
      if (versions?.some((v) => v.status === "draft"))
        throw new AppError("Ya existe un borrador: edítelo o publíquelo.", "CONFLICT");
      const latest = versions?.[0];
      if (!latest) throw new AppError("El cuestionario no tiene versiones.", "NOT_FOUND");
      const { error: cError } = await supabase.rpc("clone_questionnaire_version", {
        p_source: latest.id,
        p_target_questionnaire: questionnaireId,
        p_notes: `Basada en la versión ${latest.version_number}`,
      });
      if (cError) throw cError;
      refresh(slug, questionnaireId);
    },
    "Nueva versión en borrador creada.",
  );
}

export async function updateVersionNotes(
  slug: string,
  versionId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "questionnaires.notes",
    notesSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "questionnaires.edit");
      const draft = await requireDraft(ctx, versionId);
      const supabase = await createClient();
      const { error } = await supabase
        .from("questionnaire_versions")
        .update({ change_notes: input.changeNotes ?? null })
        .eq("organization_id", ctx.organization.id)
        .eq("id", versionId);
      if (error) throw error;
      refresh(slug, draft.questionnaire_id);
    },
    "Notas guardadas.",
  );
}

export async function discardDraft(slug: string, versionId: string): Promise<FormState> {
  return runAction(
    "questionnaires.discardDraft",
    none,
    {},
    async () => {
      const ctx = await guard(slug, "questionnaires.delete");
      const draft = await requireDraft(ctx, versionId);
      const supabase = await createClient();
      const { count } = await supabase
        .from("questionnaire_versions")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", ctx.organization.id)
        .eq("questionnaire_id", draft.questionnaire_id);
      if ((count ?? 0) <= 1)
        throw new AppError("Es la única versión: elimine el cuestionario completo.", "CONFLICT");
      const { error } = await supabase
        .from("questionnaire_versions")
        .delete()
        .eq("organization_id", ctx.organization.id)
        .eq("id", versionId);
      if (error) throw error;
      refresh(slug, draft.questionnaire_id);
    },
    "Borrador descartado.",
  );
}

export async function publishVersion(slug: string, versionId: string): Promise<FormState> {
  return runAction(
    "questionnaires.publish",
    none,
    {},
    async () => {
      const ctx = await guard(slug, "questionnaires.approve");
      const draft = await requireDraft(ctx, versionId);
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("questionnaire_versions")
        .update({ status: "published" })
        .eq("organization_id", ctx.organization.id)
        .eq("id", versionId)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new AppError("No tiene permiso para publicar.", "FORBIDDEN");
      refresh(slug, draft.questionnaire_id);
    },
    "Versión publicada. Ya es inmutable.",
  );
}

/** Archiva la versión publicada: deja de usarse en evaluaciones nuevas y conserva las existentes. */
export async function archiveQuestionnaire(
  slug: string,
  questionnaireId: string,
): Promise<FormState> {
  return runAction(
    "questionnaires.archive",
    none,
    {},
    async () => {
      const ctx = await guard(slug, "questionnaires.approve");
      await requireQuestionnaire(ctx, questionnaireId);
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("questionnaire_versions")
        .update({ status: "archived" })
        .eq("organization_id", ctx.organization.id)
        .eq("questionnaire_id", questionnaireId)
        .eq("status", "published")
        .select("id");
      if (error) throw error;
      if (!data?.length)
        throw new AppError("No hay una versión publicada para archivar.", "CONFLICT");
      refresh(slug, questionnaireId);
    },
    "Cuestionario archivado.",
  );
}

// Secciones --------------------------------------------------------------------------------
export async function addSection(
  slug: string,
  versionId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "questionnaires.addSection",
    sectionSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "questionnaires.edit");
      const draft = await requireDraft(ctx, versionId);
      const supabase = await createClient();
      const { data: last } = await supabase
        .from("questionnaire_sections")
        .select("position")
        .eq("organization_id", ctx.organization.id)
        .eq("version_id", versionId)
        .order("position", { ascending: false })
        .limit(1)
        .maybeSingle();
      const { error } = await supabase.from("questionnaire_sections").insert({
        organization_id: ctx.organization.id,
        version_id: versionId,
        title: input.title,
        description: input.description ?? null,
        position: (last?.position ?? 0) + 1,
      });
      if (error) throw error;
      refresh(slug, draft.questionnaire_id);
    },
    "Sección agregada.",
  );
}

export async function updateSection(
  slug: string,
  versionId: string,
  sectionId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "questionnaires.updateSection",
    sectionSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "questionnaires.edit");
      const draft = await requireDraft(ctx, versionId);
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("questionnaire_sections")
        .update({ title: input.title, description: input.description ?? null })
        .eq("organization_id", ctx.organization.id)
        .eq("version_id", versionId)
        .eq("id", sectionId)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new AppError("La sección no existe.", "NOT_FOUND");
      refresh(slug, draft.questionnaire_id);
    },
    "Sección actualizada.",
  );
}

export async function deleteSection(
  slug: string,
  versionId: string,
  sectionId: string,
): Promise<FormState> {
  return runAction(
    "questionnaires.deleteSection",
    none,
    {},
    async () => {
      const ctx = await guard(slug, "questionnaires.edit");
      const draft = await requireDraft(ctx, versionId);
      const supabase = await createClient();
      const { error } = await supabase
        .from("questionnaire_sections")
        .delete()
        .eq("organization_id", ctx.organization.id)
        .eq("version_id", versionId)
        .eq("id", sectionId);
      if (error) throw error;
      refresh(slug, draft.questionnaire_id);
    },
    "Sección eliminada.",
  );
}

/** Mueve una sección o pregunta una posición hacia arriba o abajo dentro de su grupo. */
export async function moveItem(
  slug: string,
  versionId: string,
  kind: "section" | "question",
  itemId: string,
  direction: "up" | "down",
): Promise<FormState> {
  return runAction("questionnaires.move", none, {}, async () => {
    const ctx = await guard(slug, "questionnaires.edit");
    const draft = await requireDraft(ctx, versionId);
    const supabase = await createClient();
    let siblings: { id: string }[] = [];
    if (kind === "section") {
      const { data, error } = await supabase
        .from("questionnaire_sections")
        .select("id")
        .eq("organization_id", ctx.organization.id)
        .eq("version_id", versionId)
        .order("position");
      if (error) throw error;
      siblings = data ?? [];
    } else {
      const { data: item, error: iError } = await supabase
        .from("questionnaire_questions")
        .select("section_id")
        .eq("organization_id", ctx.organization.id)
        .eq("version_id", versionId)
        .eq("id", itemId)
        .maybeSingle();
      if (iError) throw iError;
      if (!item) throw new AppError("La pregunta no existe.", "NOT_FOUND");
      const { data, error } = await supabase
        .from("questionnaire_questions")
        .select("id")
        .eq("organization_id", ctx.organization.id)
        .eq("version_id", versionId)
        .eq("section_id", item.section_id)
        .order("position");
      if (error) throw error;
      siblings = data ?? [];
    }
    const ids = siblings.map((s) => s.id);
    const index = ids.indexOf(itemId);
    if (index < 0) throw new AppError("El elemento no existe.", "NOT_FOUND");
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target] as string, ids[index] as string];
    const { error } = await supabase.rpc("reorder_questionnaire_items", {
      p_kind: kind,
      p_ids: ids,
    });
    if (error) throw error;
    refresh(slug, draft.questionnaire_id);
  });
}

// Preguntas --------------------------------------------------------------------------------
async function writeQuestion(
  ctx: OrgContext,
  versionId: string,
  questionId: string | null,
  input: z.infer<typeof questionSchema>,
) {
  const supabase = await createClient();
  const { data: section } = await supabase
    .from("questionnaire_sections")
    .select("id")
    .eq("organization_id", ctx.organization.id)
    .eq("version_id", versionId)
    .eq("id", input.sectionId)
    .maybeSingle();
  if (!section) throw new AppError("La sección no pertenece a este cuestionario.", "VALIDATION");

  const parsed = isChoiceType(input.type)
    ? parseOptions(input.optionsText, input.type)
    : { options: [], errors: [] };
  if (parsed.errors.length) throw new AppError(parsed.errors.join(" "), "VALIDATION");

  let condition: { id: string | null; operator: Operator | null; value: Json | null } = {
    id: null,
    operator: null,
    value: null,
  };
  if (input.conditionQuestionId && input.conditionOperator) {
    if (input.conditionQuestionId === questionId)
      throw new AppError("Una pregunta no puede depender de sí misma.", "VALIDATION");
    const { data: source } = await supabase
      .from("questionnaire_questions")
      .select("id")
      .eq("organization_id", ctx.organization.id)
      .eq("version_id", versionId)
      .eq("id", input.conditionQuestionId)
      .maybeSingle();
    if (!source)
      throw new AppError(
        "La pregunta de la condición no pertenece a este cuestionario.",
        "VALIDATION",
      );
    const operator = input.conditionOperator as Operator;
    condition = {
      id: source.id,
      operator,
      value: buildConditionValue(operator, input.conditionValue) as Json,
    };
  }

  const row = {
    section_id: input.sectionId,
    type: input.type,
    title: input.title,
    description: input.description ?? null,
    required: input.required,
    category: input.category ?? null,
    is_scored: input.isScored,
    weight: input.weight ?? 1,
    validation: buildValidation(input) as Json,
    requires_document: input.requiresDocument,
    document_hint: input.documentHint ?? null,
    visible_if_question_id: condition.id,
    visible_if_operator: condition.operator,
    visible_if_value: condition.value,
  };
  let id = questionId;
  if (id) {
    const { data, error } = await supabase
      .from("questionnaire_questions")
      .update(row)
      .eq("organization_id", ctx.organization.id)
      .eq("version_id", versionId)
      .eq("id", id)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new AppError("La pregunta no existe.", "NOT_FOUND");
  } else {
    const { data: last } = await supabase
      .from("questionnaire_questions")
      .select("position")
      .eq("organization_id", ctx.organization.id)
      .eq("version_id", versionId)
      .eq("section_id", input.sectionId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data, error } = await supabase
      .from("questionnaire_questions")
      .insert({
        ...row,
        organization_id: ctx.organization.id,
        version_id: versionId,
        position: (last?.position ?? 0) + 1,
      })
      .select("id")
      .single();
    if (error) throw error;
    id = data.id;
  }
  const { error: oError } = await supabase.rpc("replace_question_options", {
    p_question: id,
    p_options: parsed.options as unknown as Json,
  });
  if (oError) throw oError;
}

export async function saveQuestion(
  slug: string,
  versionId: string,
  questionId: string | null,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "questionnaires.saveQuestion",
    questionSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "questionnaires.edit");
      const draft = await requireDraft(ctx, versionId);
      await writeQuestion(ctx, versionId, questionId, input);
      refresh(slug, draft.questionnaire_id);
    },
    questionId ? "Pregunta actualizada." : "Pregunta agregada.",
  );
}

export async function deleteQuestion(
  slug: string,
  versionId: string,
  questionId: string,
): Promise<FormState> {
  return runAction(
    "questionnaires.deleteQuestion",
    none,
    {},
    async () => {
      const ctx = await guard(slug, "questionnaires.edit");
      const draft = await requireDraft(ctx, versionId);
      const supabase = await createClient();
      const { error } = await supabase
        .from("questionnaire_questions")
        .delete()
        .eq("organization_id", ctx.organization.id)
        .eq("version_id", versionId)
        .eq("id", questionId);
      if (error) throw error;
      refresh(slug, draft.questionnaire_id);
    },
    "Pregunta eliminada.",
  );
}
