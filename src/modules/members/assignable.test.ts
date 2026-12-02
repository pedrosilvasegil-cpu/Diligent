import { PermissionSet } from "@/lib/auth/permissions";
import { assignableRoles } from "./assignable";

const roles = [
  { key: "owner", permissions: ["members.view", "members.admin"] },
  { key: "viewer", permissions: ["members.view"] },
  { key: "custom_x", permissions: ["members.view", "audit.export"] },
];

describe("assignableRoles", () => {
  const held = new PermissionSet(["members.view", "members.admin"]);
  it("excluye roles con permisos que el usuario no posee", () => {
    expect(assignableRoles(roles, held, "admin").map((r) => r.key)).toEqual(["viewer"]);
  });
  it("el rol Propietario solo lo asigna un propietario", () => {
    expect(assignableRoles(roles, held, "owner").map((r) => r.key)).toEqual(["owner", "viewer"]);
  });
});
