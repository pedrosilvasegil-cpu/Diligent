import { z } from "zod";
import { OPERATORS, type Operator, type QuestionType } from "./types";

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

const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")])
  .optional()
  .transform((v) => v === "on" || v === "true");

const optionalNumber = (label: string) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v.replace(",", "."))))
    .pipe(z.number({ message: `${label}: número no válido` }).nullable())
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

export const questionnaireSchema = z.object({
  name: z.string().trim().min(3, "Mínimo 3 caracteres").max(150, "Máximo 150 caracteres"),
  description: optionalText(1000),
});

export const sectionSchema = z.object({
  title: z.string().trim().min(2, "Mínimo 2 caracteres").max(150, "Máximo 150 caracteres"),
  description: optionalText(1000),
});

export const notesSchema = z.object({ changeNotes: optionalText(1000) });

const QUESTION_TYPE_VALUES = [
  "short_text",
  "long_text",
  "single_choice",
  "multiple_choice",
  "dropdown",
  "yes_no",
  "number",
  "date",
  "email",
  "file",
  "shareholders_table",
  "representatives_table",
] as const satisfies readonly QuestionType[];

export interface ParsedOption {
  label: string;
  value: string;
  risk_score: number;
  is_critical: boolean;
  requires_document: boolean;
}

const slug = (label: string) =>
  label
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50) || "opcion";

/**
 * Formato de una opción por línea: «Etiqueta | puntaje | crítica | documento».
 * Ej.: «Sí | 80 | critica | doc». Los valores internos se generan a partir de la etiqueta.
 */
export function parseOptions(
  text: string,
  type: QuestionType,
): { options: ParsedOption[]; errors: string[] } {
  const errors: string[] = [];
  const options: ParsedOption[] = [];
  const used = new Set<string>();
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  lines.forEach((line, i) => {
    const [label = "", score = "", ...flags] = line.split("|").map((p) => p.trim());
    if (!label || label.length > 200) {
      errors.push(`Línea ${i + 1}: etiqueta vacía o demasiado larga.`);
      return;
    }
    const risk = score === "" ? 0 : Number(score.replace(",", "."));
    if (!Number.isFinite(risk) || risk < 0 || risk > 100) {
      errors.push(`Línea ${i + 1}: el puntaje debe estar entre 0 y 100.`);
      return;
    }
    const f = flags.map((x) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));
    for (const flag of f) {
      if (!["critica", "doc", "documento", ""].includes(flag))
        errors.push(`Línea ${i + 1}: «${flag}» no es un indicador válido (critica, doc).`);
    }
    let value = type === "yes_no" ? (i === 0 ? "yes" : "no") : slug(label);
    let n = 2;
    while (used.has(value)) value = `${slug(label)}_${n++}`;
    used.add(value);
    options.push({
      label,
      value,
      risk_score: risk,
      is_critical: f.includes("critica"),
      requires_document: f.includes("doc") || f.includes("documento"),
    });
  });
  if (type === "yes_no" && options.length !== 2)
    errors.push("Sí/No necesita exactamente 2 opciones (primero «Sí», luego «No»).");
  if (["single_choice", "multiple_choice", "dropdown"].includes(type) && options.length < 2) {
    errors.push("Indique al menos 2 opciones (una por línea).");
  }
  if (options.length > 50) errors.push("Máximo 50 opciones.");
  return { options, errors };
}

export function formatOptions(
  options: { label: string; riskScore: number; isCritical: boolean; requiresDocument: boolean }[],
) {
  return options
    .map((o) =>
      [o.label, String(o.riskScore), o.isCritical ? "critica" : "", o.requiresDocument ? "doc" : ""]
        .join(" | ")
        .replace(/( \| )+$/, ""),
    )
    .join("\n");
}

const operatorSchema = z.enum(Object.keys(OPERATORS) as [Operator, ...Operator[]], {
  message: "Operador no válido",
});

export const questionSchema = z
  .object({
    sectionId: z.uuid({ message: "Seleccione la sección" }),
    type: z.enum(QUESTION_TYPE_VALUES, { message: "Seleccione el tipo de pregunta" }),
    title: z.string().trim().min(3, "Mínimo 3 caracteres").max(300, "Máximo 300 caracteres"),
    description: optionalText(1000),
    required: checkbox,
    category: optionalText(80),
    isScored: checkbox,
    weight: optionalNumber("Ponderación"),
    optionsText: z.string().max(6000, "Demasiado texto").optional().default(""),
    minLength: optionalNumber("Mínimo de caracteres"),
    maxLength: optionalNumber("Máximo de caracteres"),
    min: optionalNumber("Valor mínimo"),
    max: optionalNumber("Valor máximo"),
    integer: checkbox,
    minDate: optionalDate,
    maxDate: optionalDate,
    minSelections: optionalNumber("Mínimo de selecciones"),
    maxSelections: optionalNumber("Máximo de selecciones"),
    minRows: optionalNumber("Mínimo de filas"),
    maxRows: optionalNumber("Máximo de filas"),
    requiresDocument: checkbox,
    documentHint: optionalText(300),
    conditionQuestionId: optionalUuid,
    conditionOperator: z.union([operatorSchema, z.literal("")]).optional(),
    conditionValue: optionalText(300),
  })
  .superRefine((q, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    const weight = q.weight ?? 1;
    if (weight < 0 || weight > 100) issue("weight", "La ponderación debe estar entre 0 y 100.");
    if (
      q.isScored &&
      !["single_choice", "multiple_choice", "dropdown", "yes_no"].includes(q.type)
    ) {
      issue("isScored", "Solo se califican las preguntas de opciones y sí/no.");
    }
    const pairs: [number | null | undefined, number | null | undefined, string, string][] = [
      [q.minLength, q.maxLength, "maxLength", "El máximo no puede ser menor que el mínimo."],
      [q.min, q.max, "max", "El máximo no puede ser menor que el mínimo."],
      [
        q.minSelections,
        q.maxSelections,
        "maxSelections",
        "El máximo no puede ser menor que el mínimo.",
      ],
      [q.minRows, q.maxRows, "maxRows", "El máximo no puede ser menor que el mínimo."],
    ];
    for (const [lo, hi, path, message] of pairs)
      if (lo != null && hi != null && hi < lo) issue(path, message);
    if (q.minDate && q.maxDate && q.maxDate < q.minDate)
      issue("maxDate", "La fecha máxima no puede ser anterior a la mínima.");
    const op = q.conditionOperator || null;
    if (Boolean(q.conditionQuestionId) !== Boolean(op)) {
      issue("conditionQuestionId", "Indique la pregunta y el operador de la condición.");
    }
    if (op && !["answered", "not_answered"].includes(op) && !q.conditionValue) {
      issue("conditionValue", "Indique el valor de la condición.");
    }
    if (
      (op === "gt" || op === "lt") &&
      q.conditionValue &&
      !Number.isFinite(Number(q.conditionValue.replace(",", ".")))
    ) {
      issue("conditionValue", "Use un número.");
    }
  });
export type QuestionInput = z.infer<typeof questionSchema>;

/** Convierte los campos planos del formulario en el JSON de validación almacenado. */
export function buildValidation(q: QuestionInput): Record<string, number | boolean | string> {
  const entries: [string, number | boolean | string | null | undefined][] = [
    ["minLength", q.minLength],
    ["maxLength", q.maxLength],
    ["min", q.min],
    ["max", q.max],
    ["integer", q.integer || null],
    ["minDate", q.minDate],
    ["maxDate", q.maxDate],
    ["minSelections", q.minSelections],
    ["maxSelections", q.maxSelections],
    ["minRows", q.minRows],
    ["maxRows", q.maxRows],
  ];
  return Object.fromEntries(entries.filter(([, v]) => v !== null && v !== undefined)) as Record<
    string,
    number | boolean | string
  >;
}

/** Valor JSON de la condición según el operador. */
export function buildConditionValue(operator: Operator, raw: string | null | undefined): unknown {
  if (operator === "answered" || operator === "not_answered") return null;
  const text = (raw ?? "").trim();
  if (operator === "gt" || operator === "lt") return Number(text.replace(",", "."));
  if (operator === "in" || operator === "not_in")
    return text
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  return text;
}
