import { initials, slugify } from "./utils";

describe("slugify", () => {
  it("normaliza acentos, mayúsculas y signos", () => {
    expect(slugify("Compañía Andina S.A.S.")).toBe("compania-andina-s-a-s");
  });
  it("elimina guiones sobrantes y limita a 60 caracteres", () => {
    expect(slugify("  --Hola  Mundo--  ")).toBe("hola-mundo");
    expect(slugify("a".repeat(80))).toHaveLength(60);
  });
});

describe("initials", () => {
  it("toma las iniciales de nombre o correo", () => {
    expect(initials("Ana María")).toBe("AM");
    expect(initials("juan.perez@acme.com")).toBe("JP");
    expect(initials(null)).toBe("?");
  });
});
