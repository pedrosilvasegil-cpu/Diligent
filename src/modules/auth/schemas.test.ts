import { newPasswordSchema, safeRedirectPath, signInSchema } from "./schemas";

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
