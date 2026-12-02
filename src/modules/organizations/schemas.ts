import { z } from "zod";
import { validateTaxId } from "@/lib/tax-id";
import { emailSchema } from "@/modules/auth/schemas";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const countrySchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .regex(/^[A-Z]{2}$/, "Use el código ISO de 2 letras (ej. CO, MX, ES)")
      .nullable(),
  )
  .optional();

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Mínimo 2 caracteres")
  .max(60, "Máximo 60 caracteres")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Solo minúsculas, números y guiones");

export const organizationProfileSchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(160, "Máximo 160 caracteres"),
  legalName: optionalText(200),
  taxId: optionalText(40),
  country: countrySchema,
});

/** Límite opcional: vacío = sin límite; si se informa, entero positivo. */
const limitSchema = (max: number, label: string) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(
      z
        .number({ error: `${label}: ingrese un número` })
        .int(`${label}: use un número entero`)
        .min(1, `${label}: mínimo 1`)
        .max(max, `${label}: máximo ${max}`)
        .nullable(),
    )
    .optional();

export const organizationLimitsSchema = z.object({
  maxUsers: limitSchema(100000, "Usuarios"),
  maxStorageMb: limitSchema(10000000, "Almacenamiento"),
});

export const createOrganizationSchema = organizationProfileSchema.extend({
  ...organizationLimitsSchema.shape,
  slug: slugSchema,
  ownerEmail: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(emailSchema.nullable())
    .optional(),
  ownerName: optionalText(200),
});

export const taxIdTypeSchema = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.enum(["RUC", "NIT", "RFC", "CUIT", "RUT", "CIF", "EIN", "OTHER"]).nullable())
  .optional();

/** Datos de la empresa editados desde el portal empresarial (incluye validación del documento tributario). */
export const updateOrganizationProfileSchema = organizationProfileSchema
  .extend({ organizationId: z.uuid(), taxIdType: taxIdTypeSchema })
  .superRefine((value, ctx) => {
    const message = validateTaxId(value.taxId, value.taxIdType, value.country);
    if (message) ctx.addIssue({ code: "custom", path: ["taxId"], message });
  });

/** ¿Es una zona horaria IANA reconocida por el entorno? */
export function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("es", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const organizationSettingsSchema = z.object({
  organizationId: z.uuid(),
  timezone: z
    .string()
    .trim()
    .min(3, "Zona horaria no válida")
    .max(64)
    .refine(isValidTimezone, "Zona horaria no válida"),
  dateFormat: z.enum(["dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"], { error: "Formato no válido" }),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Use el código ISO de 3 letras (USD, PEN…)"),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12),
  /** Casilla HTML: "on" cuando está marcada y ausente cuando no. */
  requireMfa: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true"),
  primaryColor: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(
      z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/, "Use un color hexadecimal (#1d4ed8)")
        .nullable(),
    )
    .optional(),
});

/** Edición de los datos generales y límites por el superadministrador. */
export const adminUpdateOrganizationSchema = organizationProfileSchema
  .extend(organizationLimitsSchema.shape)
  .extend({ organizationId: z.uuid() });

export const organizationStatusSchema = z
  .object({
    organizationId: z.uuid(),
    status: z.enum(["active", "suspended"]),
    reason: optionalText(500),
  })
  .refine((v) => v.status === "active" || (v.reason && v.reason.length >= 3), {
    path: ["reason"],
    message: "Indique el motivo de la suspensión",
  });

export const primaryAdminSchema = z.object({
  organizationId: z.uuid(),
  userId: z.uuid(),
});

export const organizationModuleSchema = z.object({
  organizationId: z.uuid(),
  moduleKey: z.string().regex(/^[a-z_]+$/),
  enabled: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
