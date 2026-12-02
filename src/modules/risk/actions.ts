"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertModule, assertPermission, getOrgContext, type OrgContext } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import { getVersionDefinition } from "@/modules/questionnaires/queries";
import {
  DEFAULT_CONFIG,
  parseMethodology,
  validateMethodology,
  type MethodologyFields,
  type RiskConfig,
} from "./config";
import { computeRisk } from "./engine";
import { asConfig } from "./queries";
import { approveSchema, methodologySchema, startSchema, submitSchema } from "./schemas";

const MODULE = "risk_engine";
const uuid = z.uuid();
const none = z.object({});

async function guard(slug: string, permission: Parameters<typeof assertPermission>[1]) {
  const ctx = await getOrgContext(slug);
  assertModule(ctx, MODULE);
  assertPermission(ctx, permission);
  return ctx;
}

function refresh(slug: string, assessmentId?: string) {
  revalidatePath(`/empresa/${slug}/riesgo`);
  revalidatePath(`/empresa/${slug}/riesgo/metodologia`);
  if (assessmentId) revalidatePath(`/empresa/${slug}/riesgo/evaluaciones/${assessmentId}`);
}

// Metodología ---------------------------------------------------------------------------------
async function currentDraft(ctx: OrgContext) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("risk_methodology_versions")
    .select("id, version_number, status")
    .eq("organization_id", ctx.organization.id)
    .eq("status", "draft")
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Abre un borrador nuevo copiando la versión publicada (o la metodología inicial). */
export async function createMethodologyDraft(slug: string): Promise<FormState> {
  return runAction(
    "risk.draft.create",
    none,
    {},
    async () => {
      const ctx = await guard(slug, "risk.edit");
      if (await currentDraft(ctx)) throw new AppError("Ya existe un borrador abierto.", "CONFLICT");
      const supabase = await createClient();
      const [{ data: published }, { data: last }] = await Promise.all([
        supabase
          .from("risk_methodology_versions")
          .select("config")
          .eq("organization_id", ctx.organization.id)
          .eq("status", "published")
          .maybeSingle(),
        supabase
          .from("risk_methodology_versions")
          .select("version_number")
          .eq("organization_id", ctx.organization.id)
          .order("version_number", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      const { error } = await supabase.from("risk_methodology_versions").insert({
        organization_id: ctx.organization.id,
        version_number: (last?.version_number ?? 0) + 1,
        config: (published?.config ?? (DEFAULT_CONFIG as unknown as Json)) as Json,
      });
      if (error) throw error;
      refresh(slug);
    },
    "Borrador creado.",
  );
}

/** Guarda el borrador; solo se acepta una metodología sin errores de validación. */
export async function saveMethodologyDraft(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "risk.draft.save",
    methodologySchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "risk.edit");
      const draft = await currentDraft(ctx);
      if (!draft) throw new AppError("No hay un borrador abierto.", "NOT_FOUND");
      const fields: MethodologyFields = { ...input };
      const { config, errors } = parseMethodology(fields);
      const issues = validateMethodology(config);
      const all = [...errors, ...issues.errors];
      if (all.length)
        throw new AppError(`La metodología tiene errores: ${all.join(" · ")}`, "VALIDATION");
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("risk_methodology_versions")
        .update({ config: config as unknown as Json, change_notes: input.changeNotes })
        .eq("organization_id", ctx.organization.id)
        .eq("id", draft.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new AppError("No se pudo guardar el borrador.", "FORBIDDEN");
      refresh(slug);
    },
    "Borrador guardado.",
  );
}

export async function publishMethodology(slug: string): Promise<FormState> {
  return runAction(
    "risk.publish",
    none,
    {},
    async () => {
      const ctx = await guard(slug, "risk.admin");
      const draft = await currentDraft(ctx);
      if (!draft) throw new AppError("No hay un borrador para publicar.", "NOT_FOUND");
      const supabase = await createClient();
      const { data: row, error: rError } = await supabase
        .from("risk_methodology_versions")
        .select("config")
        .eq("organization_id", ctx.organization.id)
        .eq("id", draft.id)
        .single();
      if (rError) throw rError;
      const issues = validateMethodology(asConfig(row.config));
      if (issues.errors.length)
        throw new AppError(`No se puede publicar: ${issues.errors.join(" · ")}`, "VALIDATION");
      const { data, error } = await supabase
        .from("risk_methodology_versions")
        .update({ status: "published" })
        .eq("organization_id", ctx.organization.id)
        .eq("id", draft.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new AppError("No tiene permiso para publicar.", "FORBIDDEN");
      refresh(slug);
    },
    "Metodología publicada. Es inmutable: los cambios requieren una nueva versión.",
  );
}

export async function discardMethodologyDraft(slug: string): Promise<FormState> {
  return runAction("risk.draft.discard", none, {}, async () => {
    const ctx = await guard(slug, "risk.edit");
    const draft = await currentDraft(ctx);
    if (!draft) throw new AppError("No hay un borrador abierto.", "NOT_FOUND");
    const supabase = await createClient();
    const { error } = await supabase
      .from("risk_methodology_versions")
      .delete()
      .eq("organization_id", ctx.organization.id)
      .eq("id", draft.id);
    if (error) throw error;
    refresh(slug);
  });
}

// Evaluaciones ---------------------------------------------------------------------------------
export async function startRiskEvaluation(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction("risk.start", startSchema, formDataToObject(formData), async (input) => {
    const ctx = await guard(slug, "third_parties.evaluate");
    assertModule(ctx, "questionnaires");
    const supabase = await createClient();
    const [{ data: tp }, { data: version }, { data: links }] = await Promise.all([
      supabase
        .from("third_parties")
        .select("id, type_id")
        .eq("organization_id", ctx.organization.id)
        .eq("id", input.thirdPartyId)
        .maybeSingle(),
      supabase
        .from("questionnaire_versions")
        .select("id")
        .eq("organization_id", ctx.organization.id)
        .eq("questionnaire_id", input.questionnaireId)
        .eq("status", "published")
        .maybeSingle(),
      supabase
        .from("questionnaire_third_party_types")
        .select("type_id")
        .eq("organization_id", ctx.organization.id)
        .eq("questionnaire_id", input.questionnaireId),
    ]);
    if (!tp) throw new AppError("El tercero no existe.", "NOT_FOUND");
    if (!version)
      throw new AppError("El cuestionario no tiene una versión publicada.", "VALIDATION");
    if (links?.length && !links.some((l) => l.type_id === tp.type_id))
      throw new AppError("El cuestionario no aplica al tipo de este tercero.", "VALIDATION");
    const { data: methodology } = await supabase
      .from("risk_methodology_versions")
      .select("id")
      .eq("organization_id", ctx.organization.id)
      .eq("status", "published")
      .maybeSingle();
    if (!methodology)
      throw new AppError("Publique primero la metodología de riesgo de la empresa.", "VALIDATION");
    const { data, error } = await supabase
      .from("questionnaire_assessments")
      .insert({
        organization_id: ctx.organization.id,
        third_party_id: tp.id,
        questionnaire_id: input.questionnaireId,
        version_id: version.id,
      })
      .select("id")
      .single();
    if (error) throw error;
    refresh(slug);
    redirect(`/empresa/${slug}/riesgo/evaluaciones/${data.id}`);
  });
}

/**
 * Recibe las respuestas, las valida con las reglas del cuestionario, calcula el riesgo EN EL SERVIDOR
 * con la metodología publicada y guarda el resultado junto con la metodología y los insumos usados.
 */
export async function submitRiskEvaluation(
  slug: string,
  assessmentId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "risk.submit",
    submitSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "third_parties.evaluate");
      if (!uuid.safeParse(assessmentId).success)
        throw new AppError("La evaluación no existe.", "NOT_FOUND");
      const supabase = await createClient();
      const { data: assessment, error } = await supabase
        .from("questionnaire_assessments")
        .select("*")
        .eq("organization_id", ctx.organization.id)
        .eq("id", assessmentId)
        .maybeSingle();
      if (error) throw error;
      if (!assessment) throw new AppError("La evaluación no existe.", "NOT_FOUND");
      if (assessment.status === "submitted")
        throw new AppError("La evaluación ya fue enviada.", "CONFLICT");

      const [{ data: tp }, { data: methodology }, { definition }] = await Promise.all([
        supabase
          .from("third_parties")
          .select("id, country, economic_activity, type_id")
          .eq("organization_id", ctx.organization.id)
          .eq("id", assessment.third_party_id)
          .single(),
        supabase
          .from("risk_methodology_versions")
          .select("id, config")
          .eq("organization_id", ctx.organization.id)
          .eq("status", "published")
          .maybeSingle(),
        getVersionDefinition(ctx.organization.id, assessment.version_id),
      ]);
      if (!methodology)
        throw new AppError("No hay una metodología de riesgo publicada.", "VALIDATION");
      const { data: type } = await supabase
        .from("third_party_types")
        .select("key")
        .eq("organization_id", ctx.organization.id)
        .eq("id", tp!.type_id)
        .single();
      const config: RiskConfig = asConfig(methodology.config);
      const configIssues = validateMethodology(config);
      if (configIssues.errors.length)
        throw new AppError("La metodología publicada no es válida.", "CONFIGURATION");

      // Solo se aceptan respuestas de preguntas de esta versión y hallazgos de la metodología.
      const known = new Set(definition.questions.map((q) => q.id));
      const answers = Object.fromEntries(
        Object.entries(input.answers).filter(([id]) => known.has(id)),
      );
      const notApplicable = input.notApplicable.filter((id) => known.has(id));
      const allowedFindings = new Set(config.factors.findings.map((f) => f.key));
      const findings = input.findings.filter((f) => allowedFindings.has(f));
      const context = {
        country: tp!.country,
        activity: tp!.economic_activity,
        typeKey: type?.key ?? null,
        findings,
      };

      const computed = computeRisk({ definition, answers, notApplicable, context }, config);
      if (computed.status === "invalid")
        throw new AppError(`Respuestas no válidas: ${computed.errors.join(" · ")}`, "VALIDATION");
      if (computed.status === "blocked")
        throw new AppError(
          `La metodología exige responder todas las preguntas calificables. Faltan: ${computed.missing.join(", ")}.`,
          "VALIDATION",
        );
      if (computed.status === "insufficient") throw new AppError(computed.reason, "VALIDATION");

      // Respuestas (reemplazo completo mientras la evaluación está en curso).
      const { error: dError } = await supabase
        .from("questionnaire_answers")
        .delete()
        .eq("organization_id", ctx.organization.id)
        .eq("assessment_id", assessmentId);
      if (dError) throw dError;
      const rows = [
        ...Object.entries(answers).map(([question_id, value]) => ({
          organization_id: ctx.organization.id,
          assessment_id: assessmentId,
          version_id: assessment.version_id,
          question_id,
          value: value as Json,
          not_applicable: false,
        })),
        ...notApplicable.map((question_id) => ({
          organization_id: ctx.organization.id,
          assessment_id: assessmentId,
          version_id: assessment.version_id,
          question_id,
          value: null,
          not_applicable: true,
        })),
      ];
      if (rows.length) {
        const { error: iError } = await supabase.from("questionnaire_answers").insert(rows);
        if (iError) throw iError;
      }

      const detail: Record<string, unknown> = { ...computed };
      delete detail.status;
      const { error: rError } = await supabase.from("risk_results").insert({
        organization_id: ctx.organization.id,
        assessment_id: assessmentId,
        third_party_id: assessment.third_party_id,
        methodology_version_id: methodology.id,
        questionnaire_version_id: assessment.version_id,
        config_snapshot: methodology.config,
        inputs: { answers, notApplicable, context } as unknown as Json,
        detail: detail as unknown as Json,
        auto_score: computed.score,
        auto_level: computed.level,
      });
      if (rError) throw rError;
      const { error: sError } = await supabase
        .from("questionnaire_assessments")
        .update({ status: "submitted" })
        .eq("organization_id", ctx.organization.id)
        .eq("id", assessmentId);
      if (sError) throw sError;
      refresh(slug, assessmentId);
    },
    "Evaluación calculada. Pendiente de aprobación del oficial de cumplimiento.",
  );
}

/** El oficial de cumplimiento confirma o ajusta (con justificación) la calificación final. */
export async function approveRiskResult(
  slug: string,
  resultId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "risk.approve",
    approveSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "risk.approve");
      if (!uuid.safeParse(resultId).success)
        throw new AppError("El resultado no existe.", "NOT_FOUND");
      const supabase = await createClient();
      const { data: result, error } = await supabase
        .from("risk_results")
        .select("id, assessment_id, auto_level, config_snapshot, approved_at")
        .eq("organization_id", ctx.organization.id)
        .eq("id", resultId)
        .maybeSingle();
      if (error) throw error;
      if (!result) throw new AppError("El resultado no existe.", "NOT_FOUND");
      if (result.approved_at) throw new AppError("La calificación ya fue aprobada.", "CONFLICT");
      const config = asConfig(result.config_snapshot);
      if (!config.levels.some((l) => l.key === input.level))
        throw new AppError("El nivel no pertenece a la metodología utilizada.", "VALIDATION");
      if (input.level !== result.auto_level && (input.justification ?? "").length < 20)
        throw new AppError(
          "Modificar la calificación automática requiere una justificación de al menos 20 caracteres.",
          "VALIDATION",
        );
      const { error: rpcError } = await supabase.rpc("approve_risk_result", {
        p_result: resultId,
        p_level: input.level,
        p_justification: input.justification ?? undefined,
      });
      if (rpcError) throw rpcError;
      refresh(slug, result.assessment_id);
      revalidatePath(`/empresa/${slug}/terceros`);
    },
    "Calificación final registrada.",
  );
}
