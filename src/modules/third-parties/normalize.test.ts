import { normalizeName, normalizeTaxId } from "./normalize";

describe("normalizadores de duplicados", () => {
  it("normaliza el documento tributario", () => {
    expect(normalizeTaxId("20-123.456 789")).toBe("20123456789");
    expect(normalizeTaxId("  ")).toBeNull();
    expect(normalizeTaxId(null)).toBeNull();
  });
  it("normaliza nombres sin tildes, puntuación ni sufijos societarios", () => {
    expect(normalizeName("Servicios Andinos S.A.C.")).toBe("servicios andinos");
    expect(normalizeName("SERVICIOS ANDINOS SAC")).toBe("servicios andinos");
    expect(normalizeName("Compañía Logística Ñandú LTDA")).toBe("compania logistica nandu");
    expect(normalizeName("S.A.")).toBeNull();
  });
});
