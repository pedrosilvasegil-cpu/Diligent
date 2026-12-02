import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PERMISSIONS, PermissionSet } from "./permissions";

describe("PermissionSet", () => {
  const set = new PermissionSet(["third_parties.read", "audit.read", "desconocido.permiso"]);

  it("descarta permisos fuera del catálogo", () => {
    expect(set.toArray()).toEqual(["third_parties.read", "audit.read"]);
  });

  it("evalúa has / hasAll / hasAny", () => {
    expect(set.has("audit.read")).toBe(true);
    expect(set.has("members.manage")).toBe(false);
    expect(set.hasAll(["audit.read", "third_parties.read"])).toBe(true);
    expect(set.hasAny(["members.manage", "audit.read"])).toBe(true);
  });
});

describe("catálogo de permisos", () => {
  it("coincide con la migración de base de datos", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/20261202000200_organizations_rbac.sql"),
      "utf8",
    );
    const block = sql.slice(
      sql.indexOf("insert into public.permissions"),
      sql.indexOf(";", sql.indexOf("insert into public.permissions")),
    );
    const keys = [...block.matchAll(/\('([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1]);
    expect(keys.sort()).toEqual([...PERMISSIONS].sort());
  });
});
