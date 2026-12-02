import {
  answerRisk,
  criticalAlerts,
  definitionProblems,
  evaluateCondition,
  previewScore,
  requiredDocuments,
  validateAnswer,
  validateAnswers,
  visibleQuestions,
} from "./engine";
import type { OptionDef, QuestionDef, QuestionnaireDef } from "./types";

const opt = (value: string, riskScore = 0, extra: Partial<OptionDef> = {}): OptionDef => ({
  id: `o-${value}`,
  label: value,
  value,
  position: 0,
  riskScore,
  isCritical: false,
  requiresDocument: false,
  ...extra,
});
const q = (id: string, over: Partial<QuestionDef> = {}): QuestionDef => ({
  id,
  sectionId: "s1",
  type: "short_text",
  title: `Pregunta ${id}`,
  description: null,
  required: false,
  position: Number(id.replace(/\D/g, "")) || 0,
  category: null,
  isScored: false,
  weight: 1,
  validation: {},
  requiresDocument: false,
  documentHint: null,
  condition: null,
  options: [],
  ...over,
});

const def: QuestionnaireDef = {
  sections: [{ id: "s1", title: "General", description: null, position: 1 }],
  questions: [
    q("q1", {
      type: "yes_no",
      required: true,
      isScored: true,
      weight: 3,
      options: [opt("yes", 80, { isCritical: true, requiresDocument: true }), opt("no", 0)],
    }),
    q("q2", {
      type: "long_text",
      required: true,
      validation: { minLength: 10 },
      condition: { questionId: "q1", operator: "equals", value: "yes" },
    }),
    q("q3", {
      type: "single_choice",
      isScored: true,
      weight: 1,
      options: [opt("small", 20), opt("large", 60)],
    }),
    q("q4", {
      type: "number",
      validation: { min: 0, max: 100, integer: true },
      condition: { questionId: "q2", operator: "answered", value: null },
    }),
  ],
};

describe("reglas condicionales", () => {
  it("evalúa cada operador", () => {
    expect(evaluateCondition("equals", "yes", "yes")).toBe(true);
    expect(evaluateCondition("equals", "yes", "no")).toBe(false);
    expect(evaluateCondition("equals", "a", ["a", "b"])).toBe(true);
    expect(evaluateCondition("not_equals", "yes", "no")).toBe(true);
    expect(evaluateCondition("in", ["a", "b"], "b")).toBe(true);
    expect(evaluateCondition("not_in", ["a", "b"], "c")).toBe(true);
    expect(evaluateCondition("gt", 10, "11")).toBe(true);
    expect(evaluateCondition("lt", 10, 11)).toBe(false);
    expect(evaluateCondition("answered", null, "x")).toBe(true);
    expect(evaluateCondition("answered", null, "  ")).toBe(false);
    expect(evaluateCondition("not_answered", null, undefined)).toBe(true);
  });
  it("una respuesta ausente solo cumple «sin respuesta»", () => {
    for (const op of ["equals", "not_equals", "in", "not_in", "gt", "lt"] as const) {
      expect(evaluateCondition(op, "x", undefined)).toBe(false);
    }
  });
  it("muestra u oculta preguntas según las respuestas y en cascada", () => {
    expect(visibleQuestions(def, {}).map((x) => x.id)).toEqual(["q1", "q3"]);
    expect(visibleQuestions(def, { q1: "no" }).map((x) => x.id)).toEqual(["q1", "q3"]);
    expect(visibleQuestions(def, { q1: "yes" }).map((x) => x.id)).toEqual(["q1", "q2", "q3"]);
    // q4 depende de q2, que depende de q1: sin q1=yes queda oculta aunque q2 tenga respuesta.
    expect(
      visibleQuestions(def, { q1: "no", q2: "texto largo suficiente" }).map((x) => x.id),
    ).not.toContain("q4");
    expect(
      visibleQuestions(def, { q1: "yes", q2: "texto largo suficiente" }).map((x) => x.id),
    ).toContain("q4");
  });
  it("las referencias circulares o rotas se tratan como ocultas", () => {
    const loop: QuestionnaireDef = {
      ...def,
      questions: [
        q("q1", { condition: { questionId: "q2", operator: "answered", value: null } }),
        q("q2", { condition: { questionId: "q1", operator: "answered", value: null } }),
        q("q3", { condition: { questionId: "nope", operator: "answered", value: null } }),
      ],
    };
    expect(visibleQuestions(loop, { q1: "a", q2: "b" })).toEqual([]);
  });
});

describe("validación de respuestas", () => {
  it("exige las preguntas obligatorias visibles y omite las ocultas", () => {
    expect(validateAnswers(def, {})).toEqual({ q1: "Esta pregunta es obligatoria." });
    expect(validateAnswers(def, { q1: "no", q2: "" })).toEqual({});
    expect(validateAnswers(def, { q1: "yes" })).toEqual({ q2: "Esta pregunta es obligatoria." });
  });
  it("aplica las validaciones configuradas", () => {
    expect(validateAnswers(def, { q1: "yes", q2: "corto" }).q2).toContain("al menos 10");
    expect(validateAnswer(def.questions[3] as QuestionDef, "5.5")).toBe(
      "Debe ser un número entero.",
    );
    expect(validateAnswer(def.questions[3] as QuestionDef, "500")).toContain("como máximo 100");
    expect(validateAnswer(def.questions[3] as QuestionDef, "abc")).toBe(
      "Ingrese un número válido.",
    );
    expect(validateAnswer(def.questions[3] as QuestionDef, "42")).toBeNull();
  });
  it("rechaza valores que no son opciones del cuestionario", () => {
    expect(validateAnswer(def.questions[0] as QuestionDef, "quizás")).toBe(
      "Seleccione una opción válida.",
    );
    const multi = q("m", {
      type: "multiple_choice",
      options: [opt("a"), opt("b")],
      validation: { minSelections: 1, maxSelections: 1 },
    });
    expect(validateAnswer(multi, ["a", "z"])).toBe("Seleccione opciones válidas.");
    expect(validateAnswer(multi, ["a", "b"])).toContain("como máximo 1");
    expect(validateAnswer(multi, ["a"])).toBeNull();
  });
  it("valida correo, fecha y tablas", () => {
    expect(validateAnswer(q("e", { type: "email" }), "no-es-correo")).toBe(
      "Ingrese un correo electrónico válido.",
    );
    expect(validateAnswer(q("e", { type: "email" }), "a@b.co")).toBeNull();
    const d = q("d", { type: "date", validation: { minDate: "2026-01-01" } });
    expect(validateAnswer(d, "2025-12-31")).toContain("anterior");
    expect(validateAnswer(d, "2026-02-30x")).toBe("Fecha no válida.");
    const sh = q("t", { type: "shareholders_table" });
    expect(
      validateAnswer(sh, [
        { name: "Ana", percentage: "60" },
        { name: "Luis", percentage: "50" },
      ]),
    ).toContain("100 %");
    expect(validateAnswer(sh, [{ name: "Ana", percentage: "0" }])).toContain("porcentaje");
    expect(
      validateAnswer(sh, [
        { name: "Ana", percentage: "60" },
        { name: "Luis", percentage: "40" },
      ]),
    ).toBeNull();
    expect(
      validateAnswer(q("r", { type: "representatives_table", validation: { minRows: 1 } }), [
        { name: "X" },
      ]),
    ).toContain("nombre");
  });
});

describe("puntajes, alertas y documentación", () => {
  it("toma la peor opción elegida y detecta la alerta crítica", () => {
    expect(answerRisk(def.questions[0] as QuestionDef, "yes")).toEqual({
      score: 80,
      critical: true,
    });
    expect(answerRisk(def.questions[0] as QuestionDef, "no")).toEqual({
      score: 0,
      critical: false,
    });
    expect(answerRisk(def.questions[0] as QuestionDef, undefined)).toEqual({
      score: null,
      critical: false,
    });
    expect(criticalAlerts(def, { q1: "yes" })).toHaveLength(1);
    expect(criticalAlerts(def, { q1: "no" })).toHaveLength(0);
  });
  it("calcula el promedio ponderado solo con preguntas calificables visibles y respondidas", () => {
    expect(previewScore(def, {})).toBeNull();
    // q1 (peso 3) = 80, q3 (peso 1) = 20 → (240 + 20) / 4 = 65
    expect(previewScore(def, { q1: "yes", q3: "small" })).toBe(65);
    // q3 sin responder no pesa
    expect(previewScore(def, { q1: "yes" })).toBe(80);
  });
  it("lista la documentación requerida por la respuesta", () => {
    expect(requiredDocuments(def, { q1: "yes" })).toEqual([
      expect.objectContaining({ questionId: "q1" }),
    ]);
    expect(requiredDocuments(def, { q1: "no" })).toEqual([]);
    const withDoc: QuestionnaireDef = {
      ...def,
      questions: [q("q9", { requiresDocument: true, documentHint: "Certificado" })],
    };
    expect(requiredDocuments(withDoc, { q9: "algo" })[0]?.reason).toBe("Certificado");
    expect(requiredDocuments(withDoc, {})).toEqual([]);
  });
});

describe("problemas de configuración", () => {
  it("detecta cuestionarios no publicables", () => {
    expect(definitionProblems({ sections: [], questions: [] })).toContain(
      "El cuestionario no tiene preguntas.",
    );
    const bad: QuestionnaireDef = {
      sections: [
        { id: "s1", title: "A", description: null, position: 1 },
        { id: "s2", title: "Vacía", description: null, position: 2 },
      ],
      questions: [
        q("q1", { type: "single_choice", options: [opt("a")] }),
        q("q2", { type: "yes_no", options: [opt("yes")] }),
        q("q3", { condition: { questionId: "q4", operator: "answered", value: null } }),
        q("q4"),
      ],
    };
    const problems = definitionProblems(bad).join(" | ");
    expect(problems).toContain("al menos 2 opciones");
    expect(problems).toContain("exactamente 2 opciones");
    expect(problems).toContain("no la precede");
    expect(problems).toContain("«Vacía» no tiene preguntas");
  });
  it("la definición de ejemplo es publicable", () => {
    expect(definitionProblems(def)).toEqual([]);
  });
});
