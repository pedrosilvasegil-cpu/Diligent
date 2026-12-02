import {
  buildConditionValue,
  buildValidation,
  formatOptions,
  parseOptions,
  questionnaireSchema,
  questionSchema,
} from "./schemas";

const SECTION = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const base = { sectionId: SECTION, type: "short_text", title: "Nombre del representante" };

describe("opciones de respuesta", () => {
  it("interpreta etiqueta, puntaje e indicadores", () => {
    const { options, errors } = parseOptions(
      "Sí | 80 | critica | doc\nNo | 0\nTal vez",
      "single_choice",
    );
    expect(errors).toEqual([]);
    expect(options).toEqual([
      { label: "Sí", value: "si", risk_score: 80, is_critical: true, requires_document: true },
      { label: "No", value: "no", risk_score: 0, is_critical: false, requires_document: false },
      {
        label: "Tal vez",
        value: "tal_vez",
        risk_score: 0,
        is_critical: false,
        requires_document: false,
      },
    ]);
  });
  it("genera valores únicos y fija yes/no", () => {
    expect(parseOptions("Uno\nUno", "dropdown").options.map((o) => o.value)).toEqual([
      "uno",
      "uno_2",
    ]);
    expect(parseOptions("Sí | 10\nNo | 0", "yes_no").options.map((o) => o.value)).toEqual([
      "yes",
      "no",
    ]);
  });
  it("rechaza puntajes fuera de rango, indicadores desconocidos y cantidades inválidas", () => {
    expect(parseOptions("A | 120\nB", "single_choice").errors.join(" ")).toContain("entre 0 y 100");
    expect(parseOptions("A | 1 | raro\nB", "single_choice").errors.join(" ")).toContain(
      "indicador",
    );
    expect(parseOptions("A", "single_choice").errors.join(" ")).toContain("al menos 2");
    expect(parseOptions("Sí\nNo\nQuizás", "yes_no").errors.join(" ")).toContain("exactamente 2");
  });
  it("formatea las opciones para editarlas", () => {
    expect(
      formatOptions([
        { label: "Sí", riskScore: 80, isCritical: true, requiresDocument: false },
        { label: "No", riskScore: 0, isCritical: false, requiresDocument: false },
      ]),
    ).toBe("Sí | 80 | critica\nNo | 0");
  });
});

describe("esquemas", () => {
  it("valida el cuestionario", () => {
    expect(questionnaireSchema.safeParse({ name: "ab" }).success).toBe(false);
    expect(
      questionnaireSchema.parse({ name: "Proveedores", description: "" }).description,
    ).toBeNull();
  });
  it("valida la pregunta y sus rangos", () => {
    expect(questionSchema.safeParse(base).success).toBe(true);
    const r = questionSchema.safeParse({ ...base, minLength: "10", maxLength: "5", weight: "500" });
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(["maxLength", "weight"]);
  });
  it("solo permite calificar preguntas de opciones", () => {
    expect(questionSchema.safeParse({ ...base, isScored: "on" }).error?.issues[0]?.path).toEqual([
      "isScored",
    ]);
    expect(questionSchema.safeParse({ ...base, type: "yes_no", isScored: "on" }).success).toBe(
      true,
    );
  });
  it("exige condición completa", () => {
    const only = questionSchema.safeParse({ ...base, conditionQuestionId: SECTION });
    expect(only.error?.issues.some((i) => i.path[0] === "conditionQuestionId")).toBe(true);
    const noValue = questionSchema.safeParse({
      ...base,
      conditionQuestionId: SECTION,
      conditionOperator: "equals",
    });
    expect(noValue.error?.issues.some((i) => i.path[0] === "conditionValue")).toBe(true);
    expect(
      questionSchema.safeParse({
        ...base,
        conditionQuestionId: SECTION,
        conditionOperator: "answered",
      }).success,
    ).toBe(true);
    expect(
      questionSchema.safeParse({
        ...base,
        conditionQuestionId: SECTION,
        conditionOperator: "gt",
        conditionValue: "abc",
      }).success,
    ).toBe(false);
  });
  it("construye validación y valor de condición", () => {
    const input = questionSchema.parse({
      ...base,
      type: "number",
      min: "1",
      max: "9",
      integer: "on",
    });
    expect(buildValidation(input)).toEqual({ min: 1, max: 9, integer: true });
    expect(buildConditionValue("in", "a, b ,c")).toEqual(["a", "b", "c"]);
    expect(buildConditionValue("gt", "7,5")).toBe(7.5);
    expect(buildConditionValue("answered", "x")).toBeNull();
    expect(buildConditionValue("equals", " yes ")).toBe("yes");
  });
});
