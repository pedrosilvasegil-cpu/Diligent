import {
  accountStatusSchema,
  changePasswordSchema,
  mfaCodeSchema,
  newPasswordSchema,
  profileSchema,
  safeRedirectPath,
  signInSchema,
} from "./schemas";

describe("safeRedirectPath", () => {
  it.each([
    [undefined, "/inicio"],
    ["/empresa/acme", "/empresa/acme"],
    ["https://malicioso.com", "/inicio"],
    ["//malicioso.com", "/inicio"],
    ["/\\malicioso.com", "/inicio"],
  ])("%s → %s", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });
});

describe("signInSchema", () => {
  it("normaliza el correo", () => {
    expect(signInSchema.parse({ email: "  Ana@Acme.COM ", password: "x" }).email).toBe(
      "ana@acme.com",
    );
  });
});

describe("newPasswordSchema", () => {
  it("exige complejidad y confirmación", () => {
    expect(newPasswordSchema.safeParse({ password: "corta", confirm: "corta" }).success).toBe(
      false,
    );
    expect(
      newPasswordSchema.safeParse({ password: "Segura12345", confirm: "Otra12345AA" }).success,
    ).toBe(false);
    expect(
      newPasswordSchema.safeParse({ password: "Segura12345", confirm: "Segura12345" }).success,
    ).toBe(true);
  });
});

describe("changePasswordSchema", () => {
  const valid = { current: "ActualClave1", password: "NuevaClave123", confirm: "NuevaClave123" };

  it("acepta un cambio válido", () => {
    expect(changePasswordSchema.safeParse(valid).success).toBe(true);
  });

  it("exige la contraseña actual", () => {
    const result = changePasswordSchema.safeParse({ ...valid, current: "" });
    expect(result.error?.issues[0]?.path).toEqual(["current"]);
  });

  it("rechaza una nueva contraseña igual a la actual", () => {
    const result = changePasswordSchema.safeParse({
      current: "NuevaClave123",
      password: "NuevaClave123",
      confirm: "NuevaClave123",
    });
    expect(result.error?.issues.map((i) => i.path[0])).toContain("password");
  });

  it("rechaza contraseñas débiles o que no coinciden", () => {
    expect(
      changePasswordSchema.safeParse({ ...valid, password: "corta1A", confirm: "corta1A" }).success,
    ).toBe(false);
    expect(changePasswordSchema.safeParse({ ...valid, confirm: "OtraClave1234" }).success).toBe(
      false,
    );
  });
});

describe("mfaCodeSchema", () => {
  it.each([
    ["123456", "123456"],
    [" 123 456 ", "123456"],
  ])("normaliza %j", (input, expected) => {
    expect(mfaCodeSchema.parse(input)).toBe(expected);
  });

  it.each(["12345", "1234567", "abcdef", "12 34 5a", ""])("rechaza %j", (input) => {
    expect(mfaCodeSchema.safeParse(input).success).toBe(false);
  });
});

describe("accountStatusSchema", () => {
  const userId = "5b1c8f3e-6f0a-4a43-9d8e-3d1c2f9a7b10";

  it("permite activar, bloquear o inactivar", () => {
    for (const status of ["active", "blocked", "inactive"]) {
      expect(accountStatusSchema.safeParse({ userId, status }).success).toBe(true);
    }
  });

  it("no permite asignar manualmente el estado invitado ni valores arbitrarios", () => {
    expect(accountStatusSchema.safeParse({ userId, status: "invited" }).success).toBe(false);
    expect(accountStatusSchema.safeParse({ userId, status: "admin" }).success).toBe(false);
    expect(accountStatusSchema.safeParse({ userId: "no-uuid", status: "blocked" }).success).toBe(
      false,
    );
  });
});

describe("profileSchema", () => {
  it("recorta y valida el nombre", () => {
    expect(profileSchema.parse({ fullName: "  Ana Pérez " }).fullName).toBe("Ana Pérez");
    expect(profileSchema.safeParse({ fullName: "A" }).success).toBe(false);
  });
});
