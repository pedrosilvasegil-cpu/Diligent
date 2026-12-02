import { createOrganizationSchema } from "./schemas";

describe("createOrganizationSchema", () => {
  it("convierte vacíos en null y normaliza país", () => {
    const data = createOrganizationSchema.parse({
      name: "Acme",
      slug: "acme",
      legalName: "",
      taxId: "",
      country: "co",
      ownerEmail: "",
      ownerName: "",
    });
    expect(data).toMatchObject({ legalName: null, taxId: null, country: "CO", ownerEmail: null });
  });

  it("rechaza identificadores y países inválidos", () => {
    const result = createOrganizationSchema.safeParse({
      name: "Acme",
      slug: "Acme S.A.",
      country: "COL",
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["slug", "country"]));
  });

  it("valida el correo del propietario", () => {
    expect(
      createOrganizationSchema.safeParse({ name: "Acme", slug: "acme", ownerEmail: "no-es-correo" })
        .success,
    ).toBe(false);
  });
});
