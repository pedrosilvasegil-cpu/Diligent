import type { Operator, QuestionDef, QuestionnaireDef, QuestionValidation } from "./types";
import { isChoiceType } from "./types";

/**
 * Motor puro del cuestionario: visibilidad condicional, validación de respuestas,
 * documentación requerida y alertas críticas. No depende de React ni de la base de datos,
 * de modo que el servidor y la vista previa aplican exactamente las mismas reglas.
 */
export type Answers = Record<string, unknown>;

const isEmpty = (v: unknown) =>
  v === undefined ||
  v === null ||
  (typeof v === "string" && v.trim() === "") ||
  (Array.isArray(v) && v.length === 0);

const asList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(String) : isEmpty(v) ? [] : [String(v)];

/** Evalúa un operador sobre una respuesta. Una respuesta ausente solo cumple «no tiene respuesta». */
export function evaluateCondition(operator: Operator, expected: unknown, answer: unknown): boolean {
  switch (operator) {
    case "answered":
      return !isEmpty(answer);
    case "not_answered":
      return isEmpty(answer);
  }
  if (isEmpty(answer)) return false;
  const given = asList(answer);
  const wanted = asList(expected);
  switch (operator) {
    case "equals":
      return given.length === 1 ? given[0] === wanted[0] : given.includes(wanted[0] ?? "");
    case "not_equals":
      return !given.includes(wanted[0] ?? "");
    case "in":
      return given.some((g) => wanted.includes(g));
    case "not_in":
      return !given.some((g) => wanted.includes(g));
    case "gt":
      return Number(answer) > Number(expected);
    case "lt":
      return Number(answer) < Number(expected);
  }
}

/**
 * ¿Debe mostrarse la pregunta? Una pregunta oculta por su condición oculta también a sus
 * dependientes. Las referencias circulares se tratan como ocultas (nunca hay bucle infinito).
 */
export function isVisible(
  question: QuestionDef,
  byId: ReadonlyMap<string, QuestionDef>,
  answers: Answers,
  seen: ReadonlySet<string> = new Set(),
): boolean {
  const c = question.condition;
  if (!c) return true;
  if (seen.has(question.id)) return false;
  const source = byId.get(c.questionId);
  if (!source) return false;
  const next = new Set(seen).add(question.id);
  if (!isVisible(source, byId, answers, next)) return false;
  return evaluateCondition(c.operator, c.value, answers[c.questionId]);
}

/** Preguntas en el orden de lectura (sección y posición). */
export function orderedQuestions(def: QuestionnaireDef): QuestionDef[] {
  const sectionPos = new Map(def.sections.map((s) => [s.id, s.position]));
  return [...def.questions].sort(
    (a, b) =>
      (sectionPos.get(a.sectionId) ?? 0) - (sectionPos.get(b.sectionId) ?? 0) ||
      a.position - b.position,
  );
}

export function visibleQuestions(def: QuestionnaireDef, answers: Answers): QuestionDef[] {
  const byId = new Map(def.questions.map((q) => [q.id, q]));
  return orderedQuestions(def).filter((q) => isVisible(q, byId, answers));
}

const rangeError = (v: number, min?: number, max?: number, unit = "") => {
  if (min !== undefined && v < min) return `Debe ser al menos ${min}${unit}.`;
  if (max !== undefined && v > max) return `Debe ser como máximo ${max}${unit}.`;
  return null;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Valida UNA respuesta según el tipo y la configuración. Devuelve el mensaje o null. */
export function validateAnswer(question: QuestionDef, value: unknown): string | null {
  if (isEmpty(value)) return question.required ? "Esta pregunta es obligatoria." : null;
  const v: QuestionValidation = question.validation;
  switch (question.type) {
    case "short_text":
    case "long_text": {
      if (typeof value !== "string") return "Respuesta no válida.";
      return rangeError(value.trim().length, v.minLength, v.maxLength, " caracteres");
    }
    case "email":
      return typeof value === "string" && EMAIL.test(value.trim())
        ? null
        : "Ingrese un correo electrónico válido.";
    case "number": {
      const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
      if (!Number.isFinite(n)) return "Ingrese un número válido.";
      if (v.integer && !Number.isInteger(n)) return "Debe ser un número entero.";
      return rangeError(n, v.min, v.max);
    }
    case "date": {
      if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(Date.parse(value))
      ) {
        return "Fecha no válida.";
      }
      if (v.minDate && value < v.minDate) return `La fecha no puede ser anterior a ${v.minDate}.`;
      if (v.maxDate && value > v.maxDate) return `La fecha no puede ser posterior a ${v.maxDate}.`;
      return null;
    }
    case "single_choice":
    case "dropdown":
    case "yes_no":
      return typeof value === "string" && question.options.some((o) => o.value === value)
        ? null
        : "Seleccione una opción válida.";
    case "multiple_choice": {
      if (!Array.isArray(value)) return "Respuesta no válida.";
      const valid = new Set(question.options.map((o) => o.value));
      if (value.some((x) => !valid.has(String(x)))) return "Seleccione opciones válidas.";
      if (new Set(value).size !== value.length) return "Hay opciones repetidas.";
      return rangeError(value.length, v.minSelections, v.maxSelections, " opciones");
    }
    case "shareholders_table":
    case "representatives_table": {
      if (!Array.isArray(value)) return "Respuesta no válida.";
      const rows = value as Record<string, unknown>[];
      const bad = rows.find((r) => typeof r?.name !== "string" || String(r.name).trim().length < 2);
      if (bad !== undefined || rows.some((r) => typeof r !== "object" || r === null)) {
        return "Cada fila necesita al menos el nombre.";
      }
      const rowsError = rangeError(rows.length, v.minRows, v.maxRows, " filas");
      if (rowsError) return rowsError;
      if (question.type === "shareholders_table") {
        const total = rows.reduce((s, r) => s + Number(r.percentage ?? 0), 0);
        if (rows.some((r) => !(Number(r.percentage) > 0 && Number(r.percentage) <= 100))) {
          return "Cada accionista necesita un porcentaje entre 0 y 100.";
        }
        if (total > 100.0001) return "La participación total no puede superar 100 %.";
      }
      return null;
    }
    case "file":
      return typeof value === "string" || (typeof value === "object" && value !== null)
        ? null
        : "Adjunte un archivo.";
  }
}

export type AnswerErrors = Record<string, string>;

/** Valida todas las preguntas VISIBLES; las respuestas a preguntas ocultas se ignoran. */
export function validateAnswers(def: QuestionnaireDef, answers: Answers): AnswerErrors {
  const errors: AnswerErrors = {};
  for (const q of visibleQuestions(def, answers)) {
    const message = validateAnswer(q, answers[q.id]);
    if (message) errors[q.id] = message;
  }
  return errors;
}

/** Opciones seleccionadas de una pregunta de opciones. */
export function selectedOptions(question: QuestionDef, value: unknown) {
  if (!isChoiceType(question.type)) return [];
  const chosen = new Set(asList(value));
  return question.options.filter((o) => chosen.has(o.value));
}

/** Puntaje de riesgo de una respuesta (0-100): la peor opción elegida; y si dispara alerta crítica. */
export function answerRisk(question: QuestionDef, value: unknown) {
  const options = selectedOptions(question, value);
  return {
    score: options.length ? Math.max(...options.map((o) => o.riskScore)) : null,
    critical: options.some((o) => o.isCritical),
  };
}

export interface DocumentRequirement {
  questionId: string;
  title: string;
  reason: string;
}

/** Documentación que debe adjuntarse según las respuestas (preguntas visibles). */
export function requiredDocuments(def: QuestionnaireDef, answers: Answers): DocumentRequirement[] {
  const out: DocumentRequirement[] = [];
  for (const q of visibleQuestions(def, answers)) {
    if (isEmpty(answers[q.id])) continue;
    if (q.requiresDocument) {
      out.push({
        questionId: q.id,
        title: q.title,
        reason: q.documentHint ?? "Documento de respaldo",
      });
      continue;
    }
    const option = selectedOptions(q, answers[q.id]).find((o) => o.requiresDocument);
    if (option) {
      out.push({
        questionId: q.id,
        title: q.title,
        reason: q.documentHint ?? `Requerido al responder «${option.label}»`,
      });
    }
  }
  return out;
}

export interface CriticalAlert {
  questionId: string;
  title: string;
  answer: string;
}

export function criticalAlerts(def: QuestionnaireDef, answers: Answers): CriticalAlert[] {
  const out: CriticalAlert[] = [];
  for (const q of visibleQuestions(def, answers)) {
    const critical = selectedOptions(q, answers[q.id]).filter((o) => o.isCritical);
    if (critical.length)
      out.push({
        questionId: q.id,
        title: q.title,
        answer: critical.map((o) => o.label).join(", "),
      });
  }
  return out;
}

/**
 * Puntaje estimado para la vista previa: promedio ponderado (0-100) de las preguntas
 * calificables, visibles y respondidas. La metodología de la empresa (v0.8.0) lo reemplaza
 * en las evaluaciones reales; aquí solo ayuda a revisar la configuración.
 */
export function previewScore(def: QuestionnaireDef, answers: Answers) {
  let weighted = 0;
  let totalWeight = 0;
  for (const q of visibleQuestions(def, answers)) {
    if (!q.isScored || q.weight <= 0) continue;
    const { score } = answerRisk(q, answers[q.id]);
    if (score === null) continue;
    weighted += score * q.weight;
    totalWeight += q.weight;
  }
  return totalWeight === 0 ? null : Math.round((weighted / totalWeight) * 100) / 100;
}

/** Problemas de configuración detectables sin base de datos (los mismos que impiden publicar). */
export function definitionProblems(def: QuestionnaireDef): string[] {
  const problems: string[] = [];
  if (def.questions.length === 0) problems.push("El cuestionario no tiene preguntas.");
  const order = new Map(orderedQuestions(def).map((q, i) => [q.id, i]));
  const byId = new Map(def.questions.map((q) => [q.id, q]));
  for (const s of def.sections) {
    if (!def.questions.some((q) => q.sectionId === s.id))
      problems.push(`La sección «${s.title}» no tiene preguntas.`);
  }
  for (const q of def.questions) {
    const n = q.options.length;
    if (["single_choice", "multiple_choice", "dropdown"].includes(q.type) && n < 2) {
      problems.push(`«${q.title}» necesita al menos 2 opciones.`);
    }
    if (q.type === "yes_no" && n !== 2)
      problems.push(`«${q.title}» (sí/no) necesita exactamente 2 opciones.`);
    if (q.condition) {
      const src = byId.get(q.condition.questionId);
      if (!src || (order.get(src.id) ?? 0) >= (order.get(q.id) ?? 0)) {
        problems.push(`«${q.title}» depende de una pregunta que no la precede.`);
      }
    }
  }
  return problems;
}
