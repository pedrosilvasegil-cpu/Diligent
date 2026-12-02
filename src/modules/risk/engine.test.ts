import { describe, expect, it } from "vitest";
import type { OptionDef, QuestionDef, QuestionnaireDef } from "@/modules/questionnaires/types";
import { DEFAULT_CONFIG, type RiskConfig } from "./config";
import { computeRisk, type RiskContext } from "./engine";

const opt = (value: string, riskScore: number, extra: Partial<OptionDef> = {}): OptionDef => ({
  id: `o-${value}`,
  label: value,
  value,
  position: 0,
  riskScore,
  isCritical: false,
  requiresDocument: false,
  ...extra,
});
const choice = (id: string, over: Partial<QuestionDef> = {}): QuestionDef => ({
  id,
  sectionId: "s1",
  type: "single_choice",
  title: `Pregunta ${id}`,
  description: null,
  required: false,
  position: Number(id.replace(/\D/g, "")),
  category: null,
  isScored: true,
  weight: 1,
  validation: {},
  requiresDocument: false,
  documentHint: null,
  condition: null,
  options: [opt("bajo", 0), opt("medio", 50), opt("alto", 100)],
  ...over,
});
const def = (questions: QuestionDef[]): QuestionnaireDef => ({
  sections: [{ id: "s1", title: "General", description: null, position: 1 }],
  questions,
});
const ctx: RiskContext = { country: "PE", activity: null, typeKey: "supplier", findings: [] };
const cfg = (over: Partial<RiskConfig> = {}): RiskConfig => ({
  ...structuredClone(DEFAULT_CONFIG),
  min_coverage: 0,
  ...over,
});
const run = (
  questions: QuestionDef[],
  answers: Record<string, unknown>,
  config = cfg(),
  over: { notApplicable?: string[]; context?: Partial<RiskContext> } = {},
) =>
  computeRisk(
    {
      definition: def(questions),
      answers,
      notApplicable: over.notApplicable ?? [],
      context: { ...ctx, ...over.context },
    },
    config,
  );
const ok = (r: ReturnType<typeof run>) => {
  if (r.status !== "ok") throw new Error(`estado ${r.status}`);
  return r;
};

describe("escenarios de riesgo bajo, medio y alto", () => {
  const qs = [choice("q1"), choice("q2")];
  it("bajo", () => {
    const r = ok(run(qs, { q1: "bajo", q2: "bajo" }));
    expect(r.score).toBe(0);
    expect(r.level).toBe("low");
  });
  it("medio", () => {
    const r = ok(run(qs, { q1: "medio", q2: "medio" }));
    expect(r.score).toBe(50);
    expect(r.level).toBe("medium");
  });
  it("alto", () => {
    const r = ok(run(qs, { q1: "alto", q2: "alto" }));
    expect(r.score).toBe(100);
    expect(r.level).toBe("high");
  });
  it("los umbrales son inclusivos", () => {
    const r = ok(run([choice("q1", { options: [opt("x", 34)] })], { q1: "x" }));
    expect(r.level).toBe("medium");
  });
});

describe("ponderaciones", () => {
  it("pondera por pregunta", () => {
    const r = ok(
      run([choice("q1", { weight: 3 }), choice("q2", { weight: 1 })], { q1: "alto", q2: "bajo" }),
    );
    expect(r.score).toBe(75);
  });
  it("pondera por categoría", () => {
    const qs = [choice("q1", { category: "A" }), choice("q2", { category: "B" })];
    const r = ok(run(qs, { q1: "alto", q2: "bajo" }, cfg({ category_weights: { A: 3 } })));
    expect(r.score).toBe(75);
    expect(r.categories.find((c) => c.name === "A")?.score).toBe(100);
  });
  it("las preguntas informativas no puntúan", () => {
    const qs = [choice("q1"), choice("q2", { isScored: false })];
    const r = ok(run(qs, { q1: "bajo", q2: "alto" }));
    expect(r.score).toBe(0);
    expect(r.questions.find((d) => d.id === "q2")).toBeUndefined();
  });
});

describe("alertas críticas y reglas", () => {
  it("una alerta crítica eleva el nivel aunque el puntaje sea bajo", () => {
    const qs = [
      choice("q1", { options: [opt("si", 5, { isCritical: true }), opt("no", 0)] }),
      choice("q2"),
    ];
    const r = ok(run(qs, { q1: "si", q2: "bajo" }));
    expect(r.scoreLevel).toBe("low");
    expect(r.level).toBe("high");
    expect(r.escalated).toBe(true);
    expect(r.alerts).toHaveLength(1);
    expect(r.explanation.join(" ")).toMatch(/Alerta crítica/);
  });
  it("sin nivel crítico configurado solo se informa", () => {
    const qs = [choice("q1", { options: [opt("si", 5, { isCritical: true })] })];
    const r = ok(run(qs, { q1: "si" }, cfg({ critical_min_level: null })));
    expect(r.level).toBe("low");
    expect(r.alerts).toHaveLength(1);
  });
  it("una regla de hallazgo eleva el nivel y nunca lo reduce", () => {
    const config = cfg({
      factors: { ...DEFAULT_CONFIG.factors, findings: [{ key: "pep", name: "PEP", points: 0 }] },
      rules: [
        {
          id: "pep",
          name: "PEP",
          condition: { type: "factor", kind: "finding", key: "pep" },
          level: "medium",
        },
      ],
    });
    const low = ok(run([choice("q1")], { q1: "bajo" }, config, { context: { findings: ["pep"] } }));
    expect(low.level).toBe("medium");
    const high = ok(
      run([choice("q1")], { q1: "alto" }, config, { context: { findings: ["pep"] } }),
    );
    expect(high.level).toBe("high");
    expect(high.escalated).toBe(false);
  });
  it("regla por puntaje y por categoría", () => {
    const config = cfg({
      rules: [
        {
          id: "r1",
          name: "Cat",
          condition: { type: "category_gte", category: "A", value: 90 },
          level: "high",
        },
      ],
    });
    const qs = [choice("q1", { category: "A" }), choice("q2", { category: "B", weight: 10 })];
    const r = ok(run(qs, { q1: "alto", q2: "bajo" }, config));
    expect(r.score).toBeLessThan(34);
    expect(r.level).toBe("high");
    expect(r.rules.map((x) => x.id)).toContain("r1");
  });
});

describe("factores de riesgo", () => {
  const config = cfg({
    factors: {
      country: [{ code: "VE", points: 15 }],
      activity: [{ match: "minería", points: 10 }],
      type: [{ key: "intermediary", points: 8 }],
      findings: [{ key: "sanciones", name: "Sanciones", points: 20 }],
    },
    max_factor_points: 30,
  });
  const qs = [choice("q1")];
  it("suma país, actividad y tipo", () => {
    const r = ok(
      run(qs, { q1: "bajo" }, config, {
        context: { country: "ve", activity: "Mineria artesanal", typeKey: "intermediary" },
      }),
    );
    expect(r.factorPoints).toBe(33);
    expect(r.factorPointsApplied).toBe(30);
    expect(r.score).toBe(30);
    expect(r.warnings.join(" ")).toMatch(/limita/);
  });
  it("suma hallazgos", () => {
    const r = ok(run(qs, { q1: "bajo" }, config, { context: { findings: ["sanciones"] } }));
    expect(r.score).toBe(20);
    expect(r.factors[0]?.kind).toBe("finding");
  });
  it("el puntaje no supera 100", () => {
    const r = ok(run(qs, { q1: "alto" }, config, { context: { country: "VE" } }));
    expect(r.score).toBe(100);
  });
});

describe("no aplica y datos faltantes", () => {
  const qs = [choice("q1"), choice("q2")];
  it("no aplica se excluye por defecto", () => {
    const r = ok(run(qs, { q1: "alto" }, cfg(), { notApplicable: ["q2"] }));
    expect(r.score).toBe(100);
    expect(r.questions.find((d) => d.id === "q2")?.state).toBe("not_applicable");
  });
  it("no aplica puede contar como cero o como máximo", () => {
    expect(
      ok(run(qs, { q1: "alto" }, cfg({ na_policy: "zero" }), { notApplicable: ["q2"] })).score,
    ).toBe(50);
    expect(
      ok(run(qs, { q1: "bajo" }, cfg({ na_policy: "max" }), { notApplicable: ["q2"] })).score,
    ).toBe(50);
  });
  it("faltantes: se excluyen con advertencia", () => {
    const r = ok(run(qs, { q1: "medio" }));
    expect(r.score).toBe(50);
    expect(r.coverage).toBe(0.5);
    expect(r.warnings.length).toBe(1);
  });
  it("faltantes: política conservadora cuenta el máximo", () => {
    expect(ok(run(qs, { q1: "bajo" }, cfg({ missing_policy: "max" }))).score).toBe(50);
  });
  it("faltantes: política de bloqueo", () => {
    const r = run(qs, { q1: "bajo" }, cfg({ missing_policy: "block" }));
    expect(r.status).toBe("blocked");
  });
  it("cobertura insuficiente", () => {
    const r = run(qs, { q1: "bajo" }, cfg({ min_coverage: 0.8 }));
    expect(r.status).toBe("insufficient");
  });
  it("sin respuestas calificables no hay puntaje", () => {
    expect(run(qs, {}).status).toBe("insufficient");
  });
  it("una opción inexistente invalida el cálculo", () => {
    expect(run(qs, { q1: "inventada" }).status).toBe("invalid");
  });
  it("una pregunta oculta por condición no cuenta", () => {
    const hidden = choice("q2", {
      condition: { questionId: "q1", operator: "equals", value: "alto" },
    });
    const r = ok(run([choice("q1"), hidden], { q1: "bajo" }));
    expect(r.questions.map((d) => d.id)).toEqual(["q1"]);
  });
});

describe("determinismo", () => {
  it("el mismo insumo produce el mismo resultado", () => {
    const qs = [choice("q1"), choice("q2")];
    const a = run(qs, { q1: "medio", q2: "alto" });
    const b = run(qs, { q1: "medio", q2: "alto" });
    expect(a).toEqual(b);
  });
});
