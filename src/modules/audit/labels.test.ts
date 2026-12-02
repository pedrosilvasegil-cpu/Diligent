import { describeAuditAction } from "./labels";

it("describe acciones de auditoría en español", () => {
  expect(describeAuditAction("memberships.update")).toBe("Membresía · Modificación");
  expect(describeAuditAction("auth.sign_in")).toBe("Autenticación · Inicio de sesión");
  expect(describeAuditAction("custom.thing")).toBe("custom · thing");
});
