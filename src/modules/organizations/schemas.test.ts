import {
  adminUpdateOrganizationSchema,
  createOrganizationSchema,
  organizationStatusSchema,
  primaryAdminSchema,
} from "./schemas";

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

describe("límites y suspensión", () => {
  it("interpreta vacío como sin límite y valida enteros positivos", () => {
    const ok = createOrganizationSchema.parse({
      name: "Alfa Ficticia",
      slug: "alfa",
      maxUsers: "",
      maxStorageMb: "250",
    });
    expect(ok.maxUsers).toBeNull();
    expect(ok.maxStorageMb).toBe(250);
    for (const bad of ["0", "-3", "1.5", "abc"]) {
      expect(
        createOrganizationSchema.safeParse({ name: "Alfa", slug: "alfa", maxUsers: bad }).success,
      ).toBe(false);
    }
  });

  it("exige motivo al suspender pero no al reactivar", () => {
    const id = "30000000-0000-4000-8000-00000000000a";
    expect(
      organizationStatusSchema.safeParse({ organizationId: id, status: "suspended" }).success,
    ).toBe(false);
    expect(
      organizationStatusSchema.safeParse({
        organizationId: id,
        status: "suspended",
        reason: "Mora",
      }).success,
    ).toBe(true);
    expect(
      organizationStatusSchema.safeParse({ organizationId: id, status: "active", reason: "" })
        .success,
    ).toBe(true);
  });

  it("valida la edición del superadministrador y el administrador principal", () => {
    const id = "30000000-0000-4000-8000-00000000000a";
    expect(
      adminUpdateOrganizationSchema.safeParse({ organizationId: id, name: "Beta", maxUsers: "10" })
        .success,
    ).toBe(true);
    expect(
      adminUpdateOrganizationSchema.safeParse({ organizationId: "no-uuid", name: "Beta" }).success,
    ).toBe(false);
    expect(primaryAdminSchema.safeParse({ organizationId: id, userId: "x" }).success).toBe(false);
  });
});
