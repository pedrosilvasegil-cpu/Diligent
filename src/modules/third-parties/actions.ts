"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertModule, assertPermission, getOrgContext, type OrgContext } from "@/lib/auth/session";
import { logAuditEvent } from "@/lib/audit";
import { AppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { TablesInsert } from "@/types/database";
import {
  MAX_IMPORT_BYTES,
  parseImportWorkbook,
  validateImportRows,
  type ImportRowResult,
} from "./excel";
import {
  actionPlanSchema,
  actionPlanStatusSchema,
  ALLOWED_DOCUMENT_MIME,
  DOCUMENT_TYPES,
  evaluationSchema,
  MAX_DOCUMENT_BYTES,
  relatedPersonSchema,
  statusSchema,
  thirdPartyTypeSchema,
  thirdPartyWithConfirmSchema,
  type ThirdPartyInput,
} from "./schemas";
import { getThirdPartyLookups, listExistingForDuplicates } from "./queries";

const MODULE = "third_party_dd";

/** Contexto de la empresa del espacio actual con módulo activo y permiso exigido. */
async function guard(slug: string, permission: Parameters<typeof assertPermission>[1]) {
  const ctx = await getOrgContext(slug);
  assertModule(ctx, MODULE);
  assertPermission(ctx, permission);
  return ctx;
}

function revalidate(slug: string, id?: string) {
  revalidatePath(`/empresa/${slug}/terceros`);
  if (id) revalidatePath(`/empresa/${slug}/terceros/${id}`);
  revalidatePath(`/empresa/${slug}`);
}

/** El tercero debe pertenecer a la empresa del espacio actual (además de RLS). */
async function requireThirdParty(ctx: OrgContext, id: string) {
  if (!z.uuid().safeParse(id).success) throw new AppError("El tercero no existe.", "NOT_FOUND");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_parties")
    .select("id, name")
    .eq("organization_id", ctx.organization.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError("El tercero no existe.", "NOT_FOUND");
  return data;
}

function toRow(input: ThirdPartyInput) {
  return {
    person_type: input.personType,
    type_id: input.typeId,
    country: input.country ?? null,
    tax_id_type: input.taxIdType ?? null,
    tax_id: input.taxId ?? null,
    name: input.name,
    trade_name: input.tradeName ?? null,
    economic_activity: input.economicActivity ?? null,
    address: input.address ?? null,
    city: input.city ?? null,
    contact_name: input.contactName ?? null,
    contact_email: input.contactEmail ?? null,
    contact_phone: input.contactPhone ?? null,
    business_unit_id: input.businessUnitId ?? null,
    requesting_area_id: input.requestingAreaId ?? null,
    owner_membership_id: input.ownerMembershipId ?? null,
  };
}

/** Falla si hay duplicado exacto; pide confirmación si solo hay nombres iguales o parecidos. */
async function checkDuplicates(
  ctx: OrgContext,
  input: ThirdPartyInput & { confirmSimilar?: string },
  excludeId: string | null,
) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("find_third_party_duplicates", {
    p_org: ctx.organization.id,
    p_name: input.name,
    p_tax_id: input.taxId ?? null,
    p_country: input.country ?? null,
    p_exclude: excludeId,
  });
  if (error) throw error;
  const exact = (data ?? []).find((d) => d.match_kind === "tax_id");
  if (exact) {
    throw new AppError(
      `Ya existe un tercero con ese documento en la empresa: «${exact.name}». No se permiten duplicados.`,
      "CONFLICT",
    );
  }
  const similar = data ?? [];
  if (similar.length > 0 && !input.confirmSimilar) {
    throw new AppError(
      `Posibles duplicados en la empresa: ${similar
        .slice(0, 3)
        .map((d) => `«${d.name}»`)
        .join(", ")}. Marque «Registrar de todos modos» para continuar.`,
      "CONFLICT",
    );
  }
}

export async function createThirdParty(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.create",
    thirdPartyWithConfirmSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "third_parties.create");
      await checkDuplicates(ctx, input, null);
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("third_parties")
        .insert({ organization_id: ctx.organization.id, ...toRow(input) })
        .select("id")
        .single();
      if (error) throw error;
      revalidate(slug);
      redirect(`/empresa/${slug}/terceros/${data.id}`);
    },
  );
}

export async function updateThirdParty(
  slug: string,
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.update",
    thirdPartyWithConfirmSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "third_parties.edit");
      await requireThirdParty(ctx, id);
      await checkDuplicates(ctx, input, id);
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("third_parties")
        .update(toRow(input))
        .eq("organization_id", ctx.organization.id)
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new AppError("No se pudo actualizar el tercero.", "FORBIDDEN");
      revalidate(slug, id);
    },
    "Tercero actualizado.",
  );
}

export async function changeThirdPartyStatus(
  slug: string,
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.status",
    statusSchema,
    formDataToObject(formData),
    async ({ status }) => {
      // La base de datos exige aprobar/evaluar/editar según la transición.
      const ctx = await guard(slug, "third_parties.view");
      await requireThirdParty(ctx, id);
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("third_parties")
        .update({ status })
        .eq("organization_id", ctx.organization.id)
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!data?.length)
        throw new AppError("No tiene permiso para cambiar el estado.", "FORBIDDEN");
      revalidate(slug, id);
    },
    "Estado actualizado.",
  );
}

// Personas vinculadas ----------------------------------------------------------------------
export async function addRelatedPerson(
  slug: string,
  thirdPartyId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.addPerson",
    relatedPersonSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "third_parties.edit");
      await requireThirdParty(ctx, thirdPartyId);
      const supabase = await createClient();
      const { error } = await supabase.from("third_party_related_people").insert({
        organization_id: ctx.organization.id,
        third_party_id: thirdPartyId,
        role: input.role,
        person_type: input.personType,
        full_name: input.fullName,
        document_type: input.documentType ?? null,
        document_number: input.documentNumber ?? null,
        country: input.country ?? null,
        position: input.position ?? null,
        ownership_percentage: input.ownershipPercentage ?? null,
        is_pep: input.isPep,
      });
      if (error) throw error;
      revalidate(slug, thirdPartyId);
    },
    "Persona vinculada registrada.",
  );
}

export async function removeRelatedPerson(
  slug: string,
  thirdPartyId: string,
  personId: string,
): Promise<FormState> {
  return runAction(
    "thirdParties.removePerson",
    z.object({}),
    {},
    async () => {
      const ctx = await guard(slug, "third_parties.edit");
      await requireThirdParty(ctx, thirdPartyId);
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("third_party_related_people")
        .delete()
        .eq("organization_id", ctx.organization.id)
        .eq("third_party_id", thirdPartyId)
        .eq("id", personId)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new AppError("La persona vinculada no existe.", "NOT_FOUND");
      revalidate(slug, thirdPartyId);
    },
    "Persona vinculada eliminada.",
  );
}

// Evaluaciones y planes de acción -------------------------------------------------------------
export async function addEvaluation(
  slug: string,
  thirdPartyId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.addEvaluation",
    evaluationSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "third_parties.evaluate");
      await requireThirdParty(ctx, thirdPartyId);
      const supabase = await createClient();
      const { error } = await supabase.from("third_party_evaluations").insert({
        organization_id: ctx.organization.id,
        third_party_id: thirdPartyId,
        risk_level: input.riskLevel,
        evaluated_at: input.evaluatedAt,
        valid_until: input.validUntil,
        summary: input.summary ?? null,
      });
      if (error) throw error;
      revalidate(slug, thirdPartyId);
    },
    "Evaluación registrada.",
  );
}

export async function addActionPlan(
  slug: string,
  thirdPartyId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.addPlan",
    actionPlanSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "third_parties.evaluate");
      await requireThirdParty(ctx, thirdPartyId);
      const supabase = await createClient();
      const row: TablesInsert<"third_party_action_plans"> = {
        organization_id: ctx.organization.id,
        third_party_id: thirdPartyId,
        title: input.title,
        description: input.description ?? null,
        owner_membership_id: input.ownerMembershipId ?? null,
        due_date: input.dueDate ?? null,
        evaluation_id: input.evaluationId ?? null,
      };
      const { error } = await supabase.from("third_party_action_plans").insert(row);
      if (error) throw error;
      revalidate(slug, thirdPartyId);
    },
    "Plan de acción registrado.",
  );
}

export async function setActionPlanStatus(
  slug: string,
  thirdPartyId: string,
  planId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.planStatus",
    actionPlanStatusSchema,
    formDataToObject(formData),
    async ({ status }) => {
      const ctx = await guard(slug, "third_parties.evaluate");
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("third_party_action_plans")
        .update({ status })
        .eq("organization_id", ctx.organization.id)
        .eq("third_party_id", thirdPartyId)
        .eq("id", planId)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new AppError("El plan de acción no existe.", "NOT_FOUND");
      revalidate(slug, thirdPartyId);
    },
    "Plan de acción actualizado.",
  );
}

// Tipos de tercero configurables -------------------------------------------------------------
export async function createThirdPartyType(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.createType",
    thirdPartyTypeSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await guard(slug, "third_parties.admin");
      const supabase = await createClient();
      const key = `custom_${crypto.randomUUID().slice(0, 8)}`;
      const { error } = await supabase.from("third_party_types").insert({
        organization_id: ctx.organization.id,
        key,
        name: input.name,
        description: input.description ?? null,
      });
      if (error) throw error;
      revalidatePath(`/empresa/${slug}/terceros/tipos`);
    },
    "Tipo de tercero creado.",
  );
}

export async function setThirdPartyTypeActive(
  slug: string,
  typeId: string,
  active: boolean,
): Promise<FormState> {
  return runAction(
    "thirdParties.toggleType",
    z.object({}),
    {},
    async () => {
      const ctx = await guard(slug, "third_parties.admin");
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("third_party_types")
        .update({ is_active: active })
        .eq("organization_id", ctx.organization.id)
        .eq("id", typeId)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new AppError("El tipo no existe.", "NOT_FOUND");
      revalidatePath(`/empresa/${slug}/terceros/tipos`);
    },
    active ? "Tipo activado." : "Tipo desactivado.",
  );
}

// Documentos ------------------------------------------------------------------------------
const uploadSchema = z.object({
  file: z.instanceof(File, { message: "Seleccione un archivo" }),
  docType: z.enum(DOCUMENT_TYPES).optional(),
});

export async function uploadThirdPartyDocument(
  slug: string,
  thirdPartyId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.uploadDocument",
    uploadSchema,
    formDataToObject(formData),
    async ({ file, docType }) => {
      const ctx = await guard(slug, "documents.create");
      assertPermission(ctx, "third_parties.view");
      await requireThirdParty(ctx, thirdPartyId);
      if (file.size === 0) throw new AppError("El archivo está vacío.", "VALIDATION");
      if (file.size > MAX_DOCUMENT_BYTES) {
        throw new AppError("El archivo no puede superar los 25 MB.", "VALIDATION");
      }
      if (!ALLOWED_DOCUMENT_MIME.includes(file.type)) {
        throw new AppError("Formato no permitido. Use PDF, PNG, JPG, Word o Excel.", "VALIDATION");
      }
      const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "documento";
      const path = `${ctx.organization.id}/${thirdPartyId}/${crypto.randomUUID()}-${safeName}`;
      const supabase = await createClient();
      const { error: uploadError } = await supabase.storage
        .from("documents")
        .upload(path, new Uint8Array(await file.arrayBuffer()), {
          contentType: file.type,
          upsert: false,
        });
      if (uploadError) throw uploadError;
      const { error } = await supabase.from("documents").insert({
        organization_id: ctx.organization.id,
        third_party_id: thirdPartyId,
        storage_path: path,
        file_name: safeName,
        mime_type: file.type,
        size_bytes: file.size,
        uploaded_by: ctx.userId,
        doc_type: docType ?? null,
      });
      if (error) {
        await supabase.storage.from("documents").remove([path]);
        throw error;
      }
      revalidate(slug, thirdPartyId);
    },
    "Documento cargado.",
  );
}

export async function deleteThirdPartyDocument(
  slug: string,
  thirdPartyId: string,
  documentId: string,
): Promise<FormState> {
  return runAction(
    "thirdParties.deleteDocument",
    z.object({}),
    {},
    async () => {
      const ctx = await guard(slug, "documents.delete");
      const supabase = await createClient();
      const { data: doc, error: findError } = await supabase
        .from("documents")
        .select("id, storage_path")
        .eq("organization_id", ctx.organization.id)
        .eq("third_party_id", thirdPartyId)
        .eq("id", documentId)
        .maybeSingle();
      if (findError) throw findError;
      if (!doc) throw new AppError("El documento no existe.", "NOT_FOUND");
      const { error: removeError } = await supabase.storage
        .from("documents")
        .remove([doc.storage_path]);
      if (removeError) throw removeError;
      const { error } = await supabase.from("documents").delete().eq("id", doc.id);
      if (error) throw error;
      revalidate(slug, thirdPartyId);
    },
    "Documento eliminado.",
  );
}

// Importación masiva desde Excel --------------------------------------------------------------
export interface ImportReport {
  dryRun: boolean;
  total: number;
  imported: number;
  invalid: number;
  duplicates: number;
  rows: Pick<ImportRowResult, "rowNumber" | "name" | "status" | "errors">[];
}

const importSchema = z.object({
  file: z.instanceof(File, { message: "Seleccione un archivo .xlsx" }),
  dryRun: z.string().optional(),
});

export async function importThirdParties(
  slug: string,
  _prev: FormState<ImportReport>,
  formData: FormData,
): Promise<FormState<ImportReport>> {
  return runAction(
    "thirdParties.import",
    importSchema,
    formDataToObject(formData),
    async ({ file, dryRun }): Promise<ImportReport> => {
      const ctx = await guard(slug, "third_parties.create");
      if (file.size === 0) throw new AppError("El archivo está vacío.", "VALIDATION");
      if (file.size > MAX_IMPORT_BYTES) {
        throw new AppError("El archivo no puede superar los 5 MB.", "VALIDATION");
      }
      const parsed = await parseImportWorkbook(await file.arrayBuffer());
      if (!parsed.ok) throw new AppError(parsed.error, "VALIDATION");

      const [lookups, existing] = await Promise.all([
        getThirdPartyLookups(ctx.organization.id),
        listExistingForDuplicates(ctx.organization.id),
      ]);
      const results = validateImportRows(parsed.rows, {
        types: lookups.types,
        units: lookups.units,
        areas: lookups.areas,
        members: lookups.members,
        existing,
      });
      const valid = results.filter((r) => r.status === "valid" && r.data);
      const preview = dryRun === "on";
      let imported = 0;
      if (!preview && valid.length > 0) {
        const supabase = await createClient();
        for (let i = 0; i < valid.length; i += 200) {
          const chunk = valid.slice(i, i + 200).map((r) => ({
            organization_id: ctx.organization.id,
            ...toRow(r.data as ThirdPartyInput),
          }));
          const { error } = await supabase.from("third_parties").insert(chunk);
          if (error) throw error;
          imported += chunk.length;
        }
        await logAuditEvent(supabase, {
          organizationId: ctx.organization.id,
          action: "third_parties.imported",
          entityType: "third_parties",
          metadata: {
            rows: results.length,
            imported,
            invalid: results.filter((r) => r.status === "invalid").length,
            duplicates: results.filter((r) => r.status === "duplicate").length,
          },
        });
        revalidate(slug);
      }
      return {
        dryRun: preview,
        total: results.length,
        imported,
        invalid: results.filter((r) => r.status === "invalid").length,
        duplicates: results.filter((r) => r.status === "duplicate").length,
        rows: results.map(({ rowNumber, name, status, errors }) => ({
          rowNumber,
          name,
          status,
          errors,
        })),
      };
    },
  );
}
