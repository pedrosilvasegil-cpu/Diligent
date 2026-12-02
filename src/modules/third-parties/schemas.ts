import { z } from "zod";
import { validateTaxId } from "@/lib/tax-id";
import { emailSchema } from "@/modules/auth/schemas";
import { countrySchema } from "@/modules/organizations/schemas";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

const optionalUuid = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.uuid({ message: "Identificador no válido" }).nullable())
  .optional();

const optionalEmail = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(emailSchema.nullable())
  .optional();

const optionalDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida (AAAA-MM-DD)")
      .nullable(),
  )
  .optional();

export const PERSON_TYPES = { natural: "Persona natural", legal: "Persona jurídica" } as const;
export const personTypeSchema = z.enum(["natural", "legal"], {
  message: "Seleccione el tipo de persona",
});

export const TAX_ID_KINDS = [
  "RUC",
  "NIT",
  "RFC",
  "CUIT",
  "RUT",
  "CIF",
  "EIN",
  "DNI",
  "PASSPORT",
  "OTHER",
] as const;

export const thirdPartyBaseSchema = z.object({
  personType: personTypeSchema,
  typeId: z.uuid({ message: "Seleccione el tipo de tercero" }),
  country: countrySchema,
  taxIdType: z.enum(TAX_ID_KINDS).nullable().optional(),
  taxId: optionalText(40),
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(200, "Máximo 200 caracteres"),
  tradeName: optionalText(200),
  economicActivity: optionalText(300),
  address: optionalText(300),
  city: optionalText(120),
  contactName: optionalText(200),
  contactEmail: optionalEmail,
  contactPhone: optionalText(40),
  businessUnitId: optionalUuid,
  requestingAreaId: optionalUuid,
  ownerMembershipId: optionalUuid,
});

function checkTaxId(
  value: { taxId?: string | null; taxIdType?: string | null; country?: string | null },
  ctx: z.RefinementCtx,
) {
  const message = validateTaxId(value.taxId, value.taxIdType, value.country);
  if (message) ctx.addIssue({ code: "custom", path: ["taxId"], message });
}

const emptyToNull = (v: unknown) => (v === "" ? null : v);

export const thirdPartySchema = z.preprocess((raw) => {
  if (raw && typeof raw === "object") {
    const copy = { ...(raw as Record<string, unknown>) };
    copy.taxIdType = emptyToNull(copy.taxIdType);
    return copy;
  }
  return raw;
}, thirdPartyBaseSchema.superRefine(checkTaxId));
export type ThirdPartyInput = z.infer<typeof thirdPartyBaseSchema>;

/** Confirmación explícita para guardar pese a posibles duplicados (no aplica al documento exacto). */
export const thirdPartyWithConfirmSchema = z.preprocess(
  (raw) => raw,
  thirdPartyBaseSchema.extend({ confirmSimilar: z.string().optional() }).superRefine(checkTaxId),
);

export const statusSchema = z.object({
  status: z.enum(["draft", "in_review", "approved", "rejected", "inactive"], {
    message: "Estado no válido",
  }),
});

export const RELATED_ROLES = {
  legal_representative: "Representante legal",
  shareholder: "Accionista",
  beneficial_owner: "Beneficiario final",
} as const;

export const relatedPersonSchema = z
  .object({
    role: z.enum(["legal_representative", "shareholder", "beneficial_owner"], {
      message: "Seleccione el rol",
    }),
    personType: personTypeSchema.default("natural"),
    fullName: z.string().trim().min(2, "Mínimo 2 caracteres").max(200, "Máximo 200 caracteres"),
    documentType: optionalText(20),
    documentNumber: optionalText(40),
    country: countrySchema,
    position: optionalText(120),
    ownershipPercentage: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : Number(v.replace(",", "."))))
      .pipe(
        z
          .number({ message: "Porcentaje no válido" })
          .gt(0, "Debe ser mayor que 0")
          .max(100, "No puede superar 100")
          .nullable(),
      )
      .optional(),
    isPep: z
      .union([z.literal("on"), z.literal("true"), z.literal("")])
      .optional()
      .transform((v) => v === "on" || v === "true"),
  })
  .superRefine((v, ctx) => {
    if (v.role !== "legal_representative" && v.ownershipPercentage == null) {
      ctx.addIssue({
        code: "custom",
        path: ["ownershipPercentage"],
        message: "Indique el porcentaje de participación",
      });
    }
  });

export const evaluationSchema = z
  .object({
    riskLevel: z.enum(["low", "medium", "high", "critical"], { message: "Seleccione el riesgo" }),
    evaluatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida"),
    validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha no válida"),
    summary: optionalText(2000),
  })
  .refine((v) => v.validUntil >= v.evaluatedAt, {
    path: ["validUntil"],
    message: "La vigencia no puede ser anterior a la evaluación",
  });

export const actionPlanSchema = z.object({
  title: z.string().trim().min(3, "Mínimo 3 caracteres").max(200, "Máximo 200 caracteres"),
  description: optionalText(2000),
  ownerMembershipId: optionalUuid,
  dueDate: optionalDate,
  evaluationId: optionalUuid,
});

export const actionPlanStatusSchema = z.object({
  status: z.enum(["open", "in_progress", "completed", "cancelled"], {
    message: "Estado no válido",
  }),
});

export const thirdPartyTypeSchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(80, "Máximo 80 caracteres"),
  description: optionalText(300),
});

export const DOCUMENT_TYPES = [
  "Constancia de registro tributario",
  "Contrato",
  "Estatuto o vigencia de poder",
  "Certificado de cumplimiento",
  "Declaración jurada",
  "Otro",
] as const;
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
export const ALLOWED_DOCUMENT_MIME = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

export const documentMetaSchema = z.object({
  docType: z.enum(DOCUMENT_TYPES).optional(),
});

export const filtersSchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.uuid().optional(),
  status: z.enum(["draft", "in_review", "approved", "rejected", "inactive"]).optional(),
  risk: z.enum(["low", "medium", "high", "critical"]).optional(),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  unit: z.uuid().optional(),
  area: z.uuid().optional(),
  owner: z.uuid().optional(),
  dd: z.enum(["valid", "expired", "none"]).optional(),
  person: personTypeSchema.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export type ThirdPartyFilters = z.infer<typeof filtersSchema>;
export const PAGE_SIZE = 25;

/** Lee los filtros de la URL; los valores no válidos se ignoran (nunca llegan a la consulta). */
export function parseFilters(
  params: Record<string, string | string[] | undefined>,
): ThirdPartyFilters {
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    const value = Array.isArray(v) ? v[0] : v;
    if (value) flat[k] = value;
  }
  const result: Record<string, string> = { ...flat };
  for (const key of Object.keys(flat)) {
    const single = filtersSchema.pick({ [key]: true } as never).safeParse({ [key]: flat[key] });
    if (!single.success) delete result[key];
  }
  const parsed = filtersSchema.safeParse(result);
  return parsed.success ? parsed.data : filtersSchema.parse({});
}
