import { customRoleKey, roleInputSchema } from "./schemas";

describe("roleInputSchema", () => {
  it("exige nombre y al menos un permiso válido", () => {
    expect(roleInputSchema.safeParse({ name: "A", permissions: ["audit.view"] }).success).toBe(
      false,
    );
    expect(roleInputSchema.safeParse({ name: "Rol", permissions: [] }).success).toBe(false);
    expect(roleInputSchema.safeParse({ name: "Rol", permissions: ["audit.view"] }).success).toBe(
      true,
    );
  });
  it("rechaza permisos de plataforma y duplicados se unifican", () => {
    expect(
      roleInputSchema.safeParse({ name: "Rol", permissions: ["platform.admin"] }).success,
    ).toBe(false);
    const ok = roleInputSchema.parse({ name: "Rol", permissions: ["audit.view", "audit.view"] });
    expect(ok.permissions).toEqual(["audit.view"]);
  });
  it("genera claves técnicas que cumplen la restricción de la base de datos", () => {
    expect(customRoleKey()).toMatch(/^custom_[a-f0-9]+$/);
    expect(customRoleKey()).not.toBe(customRoleKey());
  });
});
