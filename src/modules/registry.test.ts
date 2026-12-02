import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { activationOrder } from "./module-rules";
import { MODULES } from "./registry";

const root = process.cwd();
const sql = readFileSync(
  join(root, "supabase/migrations/20261202000900_module_catalog.sql"),
  "utf8",
);
const list = (text: string) => [...text.matchAll(/'([a-z_.]+)'/g)].map((m) => m[1] as string);

interface Seed {
  icon: string;
  route: string | null;
  version: string;
  availability: string;
  dependencies: string[];
  permissions: string[];
}

function parseSeeds(): Map<string, Seed> {
  const seeds = new Map<string, Seed>();
  const updates = sql.matchAll(
    /update public\.modules set\s+icon = '([a-z-]+)', route = (null|'[a-z0-9-]+'), version = '([\d.]+)', availability = '([a-z_]+)', dependencies = (?:array\[([^\]]*)\]|'\{\}'),\s+permissions = array\[([^\]]*)\]\s+where key = '([a-z_]+)'/g,
  );
  for (const m of updates) {
    seeds.set(m[7] as string, {
      icon: m[1] as string,
      route: m[2] === "null" ? null : (m[2] as string).replace(/'/g, ""),
      version: m[3] as string,
      availability: m[4] as string,
      dependencies: list(m[5] ?? ""),
      permissions: list(m[6] ?? ""),
    });
  }
  const insertRe =
    /\('([a-z_]+)', '[^']*',\s+'[^']*',\s+(?:true|false), \d+, '([a-z-]+)', '([a-z0-9-]+)', '([\d.]+)', '([a-z_]+)', (?:array\[([^\]]*)\]|'\{\}'),\s+(?:array\[([^\]]*)\]|'\{\}')\)/g;
  const addInserts = (text: string) => {
    for (const m of text.matchAll(insertRe)) {
      seeds.set(m[1] as string, {
        icon: m[2] as string,
        route: m[3] as string,
        version: m[4] as string,
        availability: m[5] as string,
        dependencies: list(m[6] ?? ""),
        permissions: list(m[7] ?? ""),
      });
    }
  };
  addInserts(sql);
  // Migraciones posteriores que suben la versión o la descripción de un módulo.
  for (const file of readdirSync(join(root, "supabase/migrations")).sort()) {
    if (file <= "20261202000900_module_catalog.sql") continue;
    const later = readFileSync(join(root, "supabase/migrations", file), "utf8");
    // Módulos nuevos sembrados por migraciones posteriores.
    addInserts(later.match(/insert into public\.modules[^;]*;/g)?.join("\n") ?? "");
    for (const m of later.matchAll(
      /update public\.modules set[^;]*?version = '([\d.]+)'[^;]*?where key = '([a-z_]+)'/g,
    )) {
      const seed = seeds.get(m[2] as string);
      if (!seed) continue;
      const statement = m[0];
      seed.version = m[1] as string;
      const availability = /availability = '([a-z_]+)'/.exec(statement);
      if (availability) seed.availability = availability[1] as string;
      const permissions = /permissions = array\[([^\]]*)\]/.exec(statement);
      if (permissions) seed.permissions = list(permissions[1] ?? "");
    }
  }
  return seeds;
}

describe("registro de módulos", () => {
  const seeds = parseSeeds();

  it("coincide con el catálogo sembrado en la migración", () => {
    expect([...seeds.keys()].sort()).toEqual(MODULES.map((m) => m.key).sort());
    for (const m of MODULES) {
      expect(seeds.get(m.key), m.key).toEqual({
        icon: m.icon,
        route: m.route,
        version: m.version,
        availability: m.availability,
        dependencies: m.dependencies,
        permissions: m.permissions,
      });
    }
  });

  it("solo usa permisos del catálogo y dependencias existentes", () => {
    for (const m of MODULES) {
      for (const p of m.permissions) expect(PERMISSIONS, `${m.key}:${p}`).toContain(p);
      for (const d of m.dependencies) expect(MODULES.map((x) => x.key)).toContain(d);
      for (const item of m.menu?.items ?? []) expect(m.permissions).toContain(item.permission);
    }
  });

  it("no tiene dependencias circulares y el núcleo siempre está disponible", () => {
    expect(() => activationOrder(MODULES.map((m) => ({ ...m, is_core: m.isCore })))).not.toThrow();
    for (const m of MODULES.filter((x) => x.isCore)) expect(m.availability).toBe("available");
  });

  it("los módulos implementados tienen pantallas que verifican que están activos", () => {
    for (const m of MODULES.filter((x) => x.availability === "available")) {
      for (const item of m.menu?.items ?? []) {
        const page = join(root, "src/app/empresa/[slug]", item.path, "page.tsx");
        expect(existsSync(page), `${m.key}: falta ${item.path}/page.tsx`).toBe(true);
        // El núcleo siempre está activo; los demás módulos deben exigirlo en cada pantalla.
        if (!m.isCore) {
          expect(readFileSync(page, "utf8"), `${item.path} debe llamar requireModule`).toContain(
            `requireModule(ctx, "${m.key}")`,
          );
        }
      }
    }
  });

  it("todas las pantallas del módulo de terceros verifican que está activo y el permiso", () => {
    const base = join(root, "src/app/empresa/[slug]/terceros");
    const pages = [
      "page.tsx",
      "nuevo/page.tsx",
      "importar/page.tsx",
      "tipos/page.tsx",
      "[id]/page.tsx",
    ];
    for (const p of pages) {
      const text = readFileSync(join(base, p), "utf8");
      expect(text, p).toContain('requireModule(ctx, "third_party_dd")');
      expect(text, p).toContain("requirePermission(ctx");
    }
    for (const r of [
      "exportar/route.ts",
      "plantilla/route.ts",
      "[id]/documentos/[docId]/route.ts",
    ]) {
      const text = readFileSync(join(base, r), "utf8");
      expect(text, r).toContain('enabledModules.includes("third_party_dd")');
      expect(text, r).toContain("permissions.has(");
    }
  });

  it("todas las pantallas del módulo de cuestionarios verifican que está activo y el permiso", () => {
    const base = join(root, "src/app/empresa/[slug]/cuestionarios");
    for (const p of ["page.tsx", "nuevo/page.tsx", "[id]/page.tsx"]) {
      const text = readFileSync(join(base, p), "utf8");
      expect(text, p).toContain('requireModule(ctx, "questionnaires")');
      expect(text, p).toContain("requirePermission(ctx");
    }
  });

  it("todas las pantallas del motor de riesgo verifican que está activo y el permiso", () => {
    const base = join(root, "src/app/empresa/[slug]/riesgo");
    for (const p of ["page.tsx", "metodologia/page.tsx", "evaluaciones/[id]/page.tsx"]) {
      const text = readFileSync(join(base, p), "utf8");
      expect(text, p).toContain('requireModule(ctx, "risk_engine")');
      expect(text, p).toContain("requirePermission(ctx");
    }
  });

  it("las claves de icono existen en el menú", async () => {
    const { MODULES: all } = await import("./registry");
    const icons = [
      "dashboard",
      "building",
      "users",
      "shield",
      "settings",
      "history",
      "handshake",
      "file",
      "layers",
      "user",
      "lock",
      "activity",
      "clipboard",
      "chart",
    ];
    for (const m of all) expect(icons).toContain(m.icon);
  });
});
