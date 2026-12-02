import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  formatMethodology,
  levelForScore,
  parseCondition,
  parseMethodology,
  validateMethodology,
  type RiskConfig,
} from "./config";

const cfg = (over: Partial<RiskConfig> = {}): RiskConfig => ({
  ...structuredClone(DEFAULT_CONFIG),
  ...over,
});

describe("validateMethodology", () => {
  it("acepta la metodología por defecto (bajo, medio, alto)", () => {
    expect(validateMethodology(DEFAULT_CONFIG).errors).toEqual([]);
  });
  it("exige umbrales ascendentes y el primero en 0", () => {
    const bad = cfg({
      levels: [
        { key: "low", name: "Bajo", min: 10, map: "low" },
        { key: "high", name: "Alto", min: 5, map: "high" },
      ],
    });
    expect(validateMethodology(bad).errors.length).toBeGreaterThan(0);
  });
  it("rechaza pesos de categoría negativos y cobertura fuera de rango", () => {
    expect(validateMethodology(cfg({ category_weights: { A: -1 } })).errors.length).toBeGreaterThan(
      0,
    );
    expect(validateMethodology(cfg({ min_coverage: 1.5 })).errors.length).toBeGreaterThan(0);
  });
  it("rechaza reglas que apuntan a niveles inexistentes", () => {
    const bad = cfg({
      rules: [{ id: "r1", name: "R", condition: { type: "critical" }, level: "extremo" }],
    });
    expect(validateMethodology(bad).errors.length).toBeGreaterThan(0);
  });
  it("detecta reglas contradictorias (misma condición, niveles distintos)", () => {
    const bad = cfg({
      rules: [
        { id: "r1", name: "A", condition: { type: "critical" }, level: "medium" },
        { id: "r2", name: "B", condition: { type: "critical" }, level: "high" },
      ],
    });
    const issues = validateMethodology(bad);
    expect([...issues.errors, ...issues.warnings].join(" ")).toMatch(/contradic|misma condici/i);
  });
  it("rechaza identificadores de regla repetidos", () => {
    const rule = { id: "r1", name: "A", condition: { type: "critical" as const }, level: "high" };
    expect(
      validateMethodology(cfg({ rules: [rule, { ...rule, name: "B" }] })).errors.length,
    ).toBeGreaterThan(0);
  });
});

describe("niveles y condiciones", () => {
  it("asigna el nivel según el umbral", () => {
    expect(levelForScore(DEFAULT_CONFIG, 0).key).toBe("low");
    expect(levelForScore(DEFAULT_CONFIG, 33.99).key).toBe("low");
    expect(levelForScore(DEFAULT_CONFIG, 34).key).toBe("medium");
    expect(levelForScore(DEFAULT_CONFIG, 100).key).toBe("high");
  });
  it("interpreta y formatea condiciones", () => {
    expect(parseCondition("critical")).toEqual({ type: "critical" });
    expect(parseCondition("score>=80")).toEqual({ type: "score_gte", value: 80 });
    expect(parseCondition("category:Integridad>=70")).toEqual({
      type: "category_gte",
      category: "Integridad",
      value: 70,
    });
    expect(parseCondition("factor:country=pe")).toEqual({
      type: "factor",
      kind: "country",
      key: "PE",
    });
    expect(parseCondition("finding=PEP")).toEqual({ type: "factor", kind: "finding", key: "pep" });
    expect(parseCondition("algo raro")).toBeNull();
  });
  it("ida y vuelta formulario ↔ metodología", () => {
    const original = cfg({
      category_weights: { Integridad: 2 },
      factors: {
        country: [{ code: "VE", points: 15 }],
        activity: [{ match: "minería", points: 10 }],
        type: [{ key: "intermediary", points: 8 }],
        findings: [{ key: "pep", name: "Persona expuesta", points: 20 }],
      },
      rules: [
        {
          id: "r1",
          name: "PEP",
          condition: { type: "factor", kind: "finding", key: "pep" },
          level: "high",
        },
      ],
    });
    const { config, errors } = parseMethodology(formatMethodology(original));
    expect(errors).toEqual([]);
    expect(config).toEqual(original);
  });
  it("informa errores de formato del formulario", () => {
    const fields = {
      ...formatMethodology(DEFAULT_CONFIG),
      levels: "low | Bajo | abc | low",
      rules: "r | R | ???? | high",
    };
    expect(parseMethodology(fields).errors.length).toBe(2);
  });
});
