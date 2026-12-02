import { parseFilters, relatedPersonSchema, thirdPartySchema, evaluationSchema } from "./schemas";

const TYPE = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("thirdPartySchema", () => {
  it("acepta un tercero mínimo y limpia campos vacíos", () => {
    const r = thirdPartySchema.parse({
      personType: "legal",
      typeId: TYPE,
      name: "Proveedor XYZ",
      taxId: "",
      country: "",
    });
    expect(r).toMatchObject({ name: "Proveedor XYZ", taxId: null, country: null });
  });
  it("rechaza nombre corto, tipo inválido y correo inválido", () => {
    const r = thirdPartySchema.safeParse({
      personType: "x",
      typeId: "no",
      name: "X",
      contactEmail: "malo",
    });
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual([
      "contactEmail",
      "name",
      "personType",
      "typeId",
    ]);
  });
  it("valida el RUC peruano", () => {
    const bad = thirdPartySchema.safeParse({
      personType: "legal",
      typeId: TYPE,
      name: "Andes",
      country: "PE",
      taxIdType: "RUC",
      taxId: "123",
    });
    expect(bad.error?.issues[0]?.path).toEqual(["taxId"]);
    const ok = thirdPartySchema.safeParse({
      personType: "legal",
      typeId: TYPE,
      name: "Andes",
      country: "PE",
      taxIdType: "RUC",
      taxId: "20123456789",
    });
    expect(ok.success).toBe(true);
  });
});

describe("relatedPersonSchema", () => {
  it("exige porcentaje para accionistas y beneficiarios", () => {
    expect(relatedPersonSchema.safeParse({ role: "shareholder", fullName: "Ana" }).success).toBe(
      false,
    );
    expect(
      relatedPersonSchema.safeParse({ role: "legal_representative", fullName: "Ana" }).success,
    ).toBe(true);
  });
  it("limita el porcentaje a (0, 100]", () => {
    expect(
      relatedPersonSchema.safeParse({
        role: "shareholder",
        fullName: "Ana",
        ownershipPercentage: "101",
      }).success,
    ).toBe(false);
    expect(
      relatedPersonSchema.safeParse({
        role: "shareholder",
        fullName: "Ana",
        ownershipPercentage: "0",
      }).success,
    ).toBe(false);
    expect(
      relatedPersonSchema.parse({
        role: "shareholder",
        fullName: "Ana",
        ownershipPercentage: "12,5",
      }).ownershipPercentage,
    ).toBe(12.5);
  });
});

describe("evaluationSchema", () => {
  it("la vigencia no puede ser anterior a la evaluación", () => {
    const r = evaluationSchema.safeParse({
      riskLevel: "low",
      evaluatedAt: "2026-05-01",
      validUntil: "2026-04-01",
    });
    expect(r.success).toBe(false);
  });
});

describe("parseFilters", () => {
  it("ignora valores inválidos y conserva los válidos", () => {
    const f = parseFilters({
      q: " andina ",
      status: "hackeado",
      risk: "high",
      page: "3",
      type: "no-uuid",
      country: "pe",
    });
    expect(f).toMatchObject({ q: "andina", risk: "high", page: 3, country: "PE" });
    expect(f.status).toBeUndefined();
    expect(f.type).toBeUndefined();
  });
  it("la página mínima es 1", () => {
    expect(parseFilters({ page: "-4" }).page).toBe(1);
  });
});
