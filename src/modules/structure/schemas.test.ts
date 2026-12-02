import { areaSchema, businessUnitSchema } from "./schemas";

describe("estructura: esquemas", () => {
  it("valida código y nombre de la unidad", () => {
    expect(businessUnitSchema.safeParse({ name: "Retail", code: "RET-1" }).success).toBe(true);
    expect(businessUnitSchema.safeParse({ name: "Retail", code: "no valido!" }).success).toBe(
      false,
    );
    expect(businessUnitSchema.safeParse({ name: "R" }).success).toBe(false);
  });
  it("normaliza vacíos a null y valida UUID", () => {
    const ok = areaSchema.parse({
      kind: "area",
      name: "Finanzas",
      businessUnitId: "",
      parentId: "",
    });
    expect(ok.businessUnitId).toBeNull();
    expect(
      areaSchema.safeParse({ kind: "area", name: "Finanzas", businessUnitId: "x" }).success,
    ).toBe(false);
    expect(areaSchema.safeParse({ kind: "otro", name: "Finanzas" }).success).toBe(false);
  });
});
