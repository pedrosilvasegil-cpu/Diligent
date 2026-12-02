import { validateTaxId } from "./tax-id";

describe("validateTaxId", () => {
  it("acepta un RUC peruano válido y rechaza otros", () => {
    expect(validateTaxId("20123456789", "RUC", "PE")).toBeNull();
    expect(validateTaxId("20 1234 56789", "RUC", "PE")).toBeNull();
    expect(validateTaxId("30123456789", "RUC", "PE")).not.toBeNull();
    expect(validateTaxId("2012345678", "RUC", "PE")).not.toBeNull();
  });
  it("valida el RUC ecuatoriano", () => {
    expect(validateTaxId("1790012345001", "RUC", "EC")).toBeNull();
    expect(validateTaxId("179001", "RUC", "EC")).not.toBeNull();
  });
  it("usa un formato genérico para otros documentos y permite vacío", () => {
    expect(validateTaxId("900.123.456-7", "NIT", "CO")).toBeNull();
    expect(validateTaxId("ab", "OTHER", "ES")).not.toBeNull();
    expect(validateTaxId("", "RUC", "PE")).toBeNull();
    expect(validateTaxId(null, null, null)).toBeNull();
  });
});
