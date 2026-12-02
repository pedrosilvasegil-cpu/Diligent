import { createThirdPartySchema } from "./schemas";

describe("createThirdPartySchema", () => {
  it("acepta un tercero mínimo", () => {
    expect(createThirdPartySchema.parse({ name: "Proveedor XYZ" })).toMatchObject({
      name: "Proveedor XYZ",
    });
  });
  it("rechaza nombre corto y correo inválido", () => {
    const result = createThirdPartySchema.safeParse({ name: "X", contactEmail: "malo" });
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(["name", "contactEmail"]);
  });
});
