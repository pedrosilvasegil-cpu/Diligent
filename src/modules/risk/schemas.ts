import { z } from "zod";

const text = (max: number) =>
  z
    .string()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => v ?? "");

/** Campos de texto de la metodología; el formato fino lo valida `parseMethodology`/`validateMethodology`. */
export const methodologySchema = z.object({
  levels: text(4000),
  categories: text(4000),
  countries: text(4000),
  activities: text(4000),
  types: text(4000),
  findings: text(4000),
  rules: text(6000),
  naPolicy: z.enum(["exclude", "zero", "max"], { message: "Política de «no aplica» no válida" }),
  missingPolicy: z.enum(["exclude", "max", "block"], {
    message: "Política de datos faltantes no válida",
  }),
  minCoverage: z.string().trim().min(1, "Indique la cobertura mínima").max(10),
  maxFactorPoints: z.string().trim().min(1, "Indique el tope de factores").max(10),
  criticalMinLevel: text(30),
  validityDays: z.string().trim().min(1, "Indique la vigencia").max(10),
  changeNotes: text(1000).transform((v) => (v.trim() === "" ? null : v.trim())),
});

export const startSchema = z.object({
  thirdPartyId: z.uuid({ message: "Seleccione un tercero" }),
  questionnaireId: z.uuid({ message: "Seleccione un cuestionario" }),
});

const jsonText = <T extends z.ZodType>(schema: T, label: string) =>
  z
    .string()
    .max(200_000)
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined;
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: `${label}: formato no válido` });
        return z.NEVER;
      }
    })
    .pipe(schema.optional());

export const submitSchema = z.object({
  answers: jsonText(z.record(z.string(), z.unknown()), "Respuestas").transform((v) => v ?? {}),
  notApplicable: jsonText(z.array(z.uuid()), "No aplica").transform((v) => v ?? []),
  findings: z
    .string()
    .max(2000)
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
});

export const approveSchema = z.object({
  level: z.string().trim().min(1, "Seleccione el nivel final").max(30),
  justification: z
    .string()
    .trim()
    .max(2000, "Máximo 2000 caracteres")
    .optional()
    .transform((v) => (v ? v : null)),
});
