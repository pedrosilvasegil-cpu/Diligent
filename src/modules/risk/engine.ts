import {
  answerRisk,
  criticalAlerts,
  validateAnswers,
  visibleQuestions,
  type Answers,
} from "@/modules/questionnaires/engine";
import type { QuestionnaireDef } from "@/modules/questionnaires/types";
import {
  levelForScore,
  levelIndex,
  type FactorKind,
  type RiskConfig,
  type RiskRule,
} from "./config";

/**
 * Motor de evaluación de riesgos (puro y determinista). Se ejecuta en el servidor: la interfaz
 * solo muestra su resultado. Cada cálculo devuelve el detalle que explica la calificación.
 */
export interface RiskContext {
  country: string | null;
  activity: string | null;
  /** Clave del tipo de tercero (supplier, intermediary…). */
  typeKey: string | null;
  /** Claves de hallazgos marcados por el evaluador o detectados (p. ej. «pep»). */
  findings: string[];
}

export interface RiskInputs {
  definition: QuestionnaireDef;
  answers: Answers;
  /** Preguntas marcadas como «no aplica». */
  notApplicable: string[];
  context: RiskContext;
}

export interface QuestionDetail {
  id: string;
  title: string;
  category: string | null;
  state: "answered" | "not_applicable" | "missing";
  answer: string | null;
  score: number | null;
  weight: number;
  categoryWeight: number;
  effectiveWeight: number;
  counted: boolean;
  /** Aporte al puntaje base (puntos). */
  contribution: number;
  note: string | null;
}

export interface FactorDetail {
  kind: FactorKind;
  key: string;
  label: string;
  points: number;
}

export interface RuleDetail {
  id: string;
  name: string;
  level: string;
  reason: string;
}

export type RiskComputation =
  | {
      status: "ok";
      score: number;
      baseScore: number;
      factorPoints: number;
      factorPointsApplied: number;
      scoreLevel: string;
      level: string;
      escalated: boolean;
      coverage: number;
      categories: { name: string; weight: number; score: number }[];
      questions: QuestionDetail[];
      factors: FactorDetail[];
      rules: RuleDetail[];
      alerts: { questionId: string; title: string; answer: string }[];
      warnings: string[];
      explanation: string[];
    }
  | { status: "invalid"; errors: string[] }
  | { status: "blocked"; missing: string[] }
  | { status: "insufficient"; reason: string; coverage: number };

const round2 = (n: number) => Math.round(n * 100) / 100;
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

function answerLabel(question: QuestionnaireDef["questions"][number], value: unknown): string {
  const chosen = new Set(Array.isArray(value) ? value.map(String) : [String(value)]);
  const labels = question.options.filter((o) => chosen.has(o.value)).map((o) => o.label);
  return labels.length ? labels.join(", ") : String(value);
}

export function computeRisk(inputs: RiskInputs, config: RiskConfig): RiskComputation {
  const { definition, notApplicable, context } = inputs;
  const na = new Set(notApplicable);
  // Una pregunta «no aplica» no tiene respuesta: no activa condiciones ni alertas.
  const answers: Answers = Object.fromEntries(
    Object.entries(inputs.answers).filter(([id]) => !na.has(id)),
  );

  // Respuestas inválidas (opciones inexistentes, rangos…) invalidan el cálculo.
  const problems = validateAnswers(definition, answers);
  const naRequired = definition.questions.filter((q) => na.has(q.id) && q.required);
  void naRequired; // «no aplica» se admite incluso en obligatorias; el evaluador lo justifica en el detalle.
  const invalid = Object.entries(problems).filter(
    ([id]) => !na.has(id) && answers[id] !== undefined && answers[id] !== "",
  );
  if (invalid.length) {
    return {
      status: "invalid",
      errors: invalid.map(
        ([id, m]) => `${definition.questions.find((q) => q.id === id)?.title ?? id}: ${m}`,
      ),
    };
  }

  const visible = visibleQuestions(definition, answers);
  const warnings: string[] = [];
  const explanation: string[] = [];
  const questions: QuestionDetail[] = [];
  const unanswered: string[] = [];
  let weightedSum = 0;
  let countedWeight = 0;
  let answeredWeight = 0;
  let totalWeight = 0;

  for (const q of visible) {
    if (!q.isScored || q.weight <= 0) continue; // preguntas informativas: no puntúan
    const categoryWeight = q.category ? (config.category_weights[q.category] ?? 1) : 1;
    const weight = round2(q.weight * categoryWeight);
    const detail: QuestionDetail = {
      id: q.id,
      title: q.title,
      category: q.category,
      state: "answered",
      answer: null,
      score: null,
      weight: q.weight,
      categoryWeight,
      effectiveWeight: weight,
      counted: false,
      contribution: 0,
      note: null,
    };
    const value = answers[q.id];
    const empty =
      value === undefined ||
      value === null ||
      value === "" ||
      (Array.isArray(value) && value.length === 0);
    if (na.has(q.id)) {
      detail.state = "not_applicable";
      if (config.na_policy === "exclude") detail.note = "No aplica: se excluye del cálculo.";
      else {
        detail.score = config.na_policy === "max" ? 100 : 0;
        detail.counted = true;
        detail.note = `No aplica: cuenta como ${detail.score} puntos (política de la metodología).`;
        totalWeight += weight;
        answeredWeight += weight;
      }
    } else if (empty) {
      detail.state = "missing";
      unanswered.push(q.title);
      if (config.missing_policy === "max") {
        detail.score = 100;
        detail.counted = true;
        detail.note = "Sin respuesta: cuenta como riesgo máximo (política conservadora).";
        totalWeight += weight;
      } else {
        detail.note = "Sin respuesta: se excluye del cálculo.";
        totalWeight += weight;
      }
    } else {
      const { score } = answerRisk(q, value);
      detail.answer = answerLabel(q, value);
      detail.score = score;
      detail.counted = score !== null;
      totalWeight += weight;
      if (score !== null) answeredWeight += weight;
    }
    if (detail.counted && detail.score !== null) {
      weightedSum += detail.score * weight;
      countedWeight += weight;
    }
    questions.push(detail);
  }

  if (config.missing_policy === "block" && unanswered.length)
    return { status: "blocked", missing: unanswered };
  const coverage = totalWeight === 0 ? 0 : round2(answeredWeight / totalWeight);
  if (countedWeight === 0) {
    return {
      status: "insufficient",
      reason: "No hay respuestas calificables para calcular el puntaje.",
      coverage,
    };
  }
  if (coverage < config.min_coverage) {
    return {
      status: "insufficient",
      reason: `Solo se respondió el ${Math.round(coverage * 100)} % del peso calificable; la metodología exige al menos ${Math.round(config.min_coverage * 100)} %.`,
      coverage,
    };
  }
  if (unanswered.length && config.missing_policy === "exclude") {
    warnings.push(
      `${unanswered.length} pregunta(s) calificable(s) sin responder se excluyeron del cálculo (cobertura ${Math.round(coverage * 100)} %).`,
    );
  }

  const baseScore = round2(weightedSum / countedWeight);
  for (const d of questions)
    if (d.counted && d.score !== null)
      d.contribution = round2((d.score * d.effectiveWeight) / countedWeight);

  // Categorías
  const byCategory = new Map<string, { sum: number; weight: number }>();
  for (const d of questions) {
    if (!d.counted || d.score === null || !d.category) continue;
    const c = byCategory.get(d.category) ?? { sum: 0, weight: 0 };
    c.sum += d.score * d.effectiveWeight;
    c.weight += d.effectiveWeight;
    byCategory.set(d.category, c);
  }
  const categories = [...byCategory.entries()].map(([name, c]) => ({
    name,
    weight: config.category_weights[name] ?? 1,
    score: round2(c.sum / c.weight),
  }));

  // Factores de riesgo (país, actividad, tipo de tercero y hallazgos)
  const factors: FactorDetail[] = [];
  const country = context.country?.toUpperCase() ?? null;
  for (const f of config.factors.country) {
    if (country === f.code)
      factors.push({ kind: "country", key: f.code, label: `País ${f.code}`, points: f.points });
  }
  const activity = context.activity ? fold(context.activity) : "";
  for (const f of config.factors.activity) {
    if (activity && activity.includes(fold(f.match)))
      factors.push({
        kind: "activity",
        key: f.match,
        label: `Actividad «${f.match}»`,
        points: f.points,
      });
  }
  for (const f of config.factors.type) {
    if (context.typeKey === f.key)
      factors.push({
        kind: "type",
        key: f.key,
        label: `Tipo de tercero «${f.key}»`,
        points: f.points,
      });
  }
  const selected = new Set(context.findings);
  for (const f of config.factors.findings) {
    if (selected.has(f.key))
      factors.push({ kind: "finding", key: f.key, label: `Hallazgo: ${f.name}`, points: f.points });
  }
  const factorPoints = round2(factors.reduce((s, f) => s + f.points, 0));
  const factorPointsApplied = Math.min(factorPoints, config.max_factor_points);
  if (factorPointsApplied < factorPoints) {
    warnings.push(
      `Los factores suman ${factorPoints} puntos pero la metodología limita el aporte a ${config.max_factor_points}.`,
    );
  }
  const score = round2(Math.min(100, baseScore + factorPointsApplied));

  const scoreLevel = levelForScore(config, score);
  const alerts = criticalAlerts(definition, answers);
  let levelIdx = levelIndex(config, scoreLevel.key);
  const rules: RuleDetail[] = [];
  const raise = (rule: { id: string; name: string; level: string }, reason: string) => {
    const idx = levelIndex(config, rule.level);
    rules.push({ id: rule.id, name: rule.name, level: rule.level, reason });
    if (idx > levelIdx) levelIdx = idx;
  };
  if (alerts.length && config.critical_min_level) {
    raise(
      { id: "critical_alert", name: "Alerta crítica", level: config.critical_min_level },
      `Respuesta crítica: ${alerts.map((a) => `«${a.title}» = ${a.answer}`).join("; ")}.`,
    );
  }
  const categoryScore = new Map(categories.map((c) => [c.name, c.score]));
  const present = new Set(factors.map((f) => `${f.kind}:${f.key}`));
  for (const rule of config.rules) {
    const reason = ruleFires(rule, { alerts: alerts.length > 0, score, categoryScore, present });
    if (reason) raise(rule, reason);
  }
  const final = config.levels[levelIdx] ?? scoreLevel;
  const escalated = final.key !== scoreLevel.key;

  // Explicación
  const top = [...questions]
    .filter((d) => d.contribution > 0)
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, 3);
  explanation.push(
    `Puntaje base ${baseScore} (promedio ponderado de ${questions.filter((d) => d.counted).length} pregunta(s) calificable(s)).`,
  );
  if (top.length)
    explanation.push(
      `Mayor aporte: ${top.map((d) => `«${d.title}» (${d.answer ?? d.note}) ${d.contribution} pts`).join("; ")}.`,
    );
  if (factors.length)
    explanation.push(
      `Factores de riesgo: ${factors.map((f) => `${f.label} +${f.points}`).join("; ")}${factorPointsApplied < factorPoints ? ` (limitado a ${factorPointsApplied})` : ""}.`,
    );
  explanation.push(`Puntaje final ${score} → nivel ${scoreLevel.name} según los umbrales.`);
  for (const r of rules) {
    const target = config.levels.find((l) => l.key === r.level)?.name ?? r.level;
    explanation.push(`Regla «${r.name}»: ${r.reason} Eleva al menos a ${target}.`);
  }
  explanation.push(
    escalated
      ? `Nivel automático: ${final.name} (elevado por reglas desde ${scoreLevel.name}).`
      : `Nivel automático: ${final.name}.`,
  );

  return {
    status: "ok",
    score,
    baseScore,
    factorPoints,
    factorPointsApplied,
    scoreLevel: scoreLevel.key,
    level: final.key,
    escalated,
    coverage,
    categories,
    questions,
    factors,
    rules,
    alerts,
    warnings,
    explanation,
  };
}

function ruleFires(
  rule: RiskRule,
  state: {
    alerts: boolean;
    score: number;
    categoryScore: Map<string, number>;
    present: Set<string>;
  },
): string | null {
  const c = rule.condition;
  switch (c.type) {
    case "critical":
      return state.alerts ? "Hay respuestas con alerta crítica." : null;
    case "score_gte":
      return state.score >= c.value
        ? `El puntaje ${state.score} es mayor o igual a ${c.value}.`
        : null;
    case "category_gte": {
      const s = state.categoryScore.get(c.category);
      return s !== undefined && s >= c.value
        ? `La categoría «${c.category}» obtuvo ${s} (umbral ${c.value}).`
        : null;
    }
    case "factor":
      return state.present.has(`${c.kind}:${c.key}`)
        ? `Se presenta el factor ${c.kind} «${c.key}».`
        : null;
  }
}
