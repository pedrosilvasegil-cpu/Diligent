import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ACTIONS, isPermission, PERMISSIONS, PermissionSet } from "./permissions";

describe("PermissionSet", () => {
  const set = new PermissionSet([
    "third_parties.view",
    "audit.view",
    "desconocido.permiso",
    "platform.admin",
  ]);

  it("descarta permisos fuera del catálogo", () => {
    expect(set.toArray()).toEqual(["third_parties.view", "audit.view"]);
  });

  it("evalúa has / hasAll / hasAny", () => {
    expect(set.has("audit.view")).toBe(true);
    expect(set.has("members.admin")).toBe(false);
    expect(set.hasAll(["audit.view", "third_parties.view"])).toBe(true);
    expect(set.hasAny(["members.admin", "audit.view"])).toBe(true);
  });
});

describe("catálogo de permisos", () => {
  // El catálogo nace en la migración 0008 y las siguientes lo amplían.
  const dir = join(process.cwd(), "supabase/migrations");
  const sql = readdirSync(dir)
    .filter((f) => f >= "20261202000800")
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .join("\n");
  const rows = [
    ...sql.matchAll(
      /\('([a-z_]+\.[a-z_]+)',\s*'[^']*',\s*'([a-z_]+)',\s*'([a-z_]+)',\s*(true|false),/g,
    ),
  ].map((m) => ({ key: m[1] ?? "", assignable: m[4] === "true" }));

  it("coincide con la migración de base de datos", () => {
    const keys = rows.filter((r) => r.assignable).map((r) => r.key);
    expect(keys.sort()).toEqual([...PERMISSIONS].sort());
  });

  it("los permisos de plataforma no existen en el catálogo asignable", () => {
    const platform = rows.filter((r) => !r.assignable).map((r) => r.key);
    expect(platform).toContain("platform.admin");
    for (const key of platform) expect(isPermission(key)).toBe(false);
  });

  it("cubre las ocho acciones solicitadas", () => {
    const used = new Set<string>(PERMISSIONS.map((p) => p.split(".")[1] ?? ""));
    expect([...used].sort()).toEqual([...ACTIONS].sort());
  });
});
