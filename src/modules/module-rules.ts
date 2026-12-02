/**
 * Reglas de activación de módulos (lógica pura, sin servidor). Es el espejo en la
 * aplicación del trigger `guard_org_module_change` de la base de datos, que es la
 * autoridad: aquí se calculan los motivos para explicarlos en la interfaz y para
 * fallar rápido en el servidor con un mensaje claro.
 */
export interface CatalogEntry {
  key: string;
  name: string;
  is_core: boolean;
  availability: "available" | "in_development" | "disabled";
  dependencies: string[];
}

export interface ActivationContext {
  catalog: readonly CatalogEntry[];
  /** Claves de módulos activos en la empresa. */
  enabled: ReadonlySet<string>;
  /** Solo entornos de desarrollo (platform_settings.allow_in_development_modules). */
  allowInDevelopment?: boolean;
}

const byKey = (catalog: readonly CatalogEntry[], key: string) => catalog.find((m) => m.key === key);

/** Motivos por los que NO se puede activar el módulo (vacío = se puede). */
export function activationBlockers(key: string, ctx: ActivationContext): string[] {
  const entry = byKey(ctx.catalog, key);
  if (!entry) return ["El módulo no existe."];
  const reasons: string[] = [];
  if (entry.availability === "in_development" && !ctx.allowInDevelopment) {
    reasons.push("Está en desarrollo: aún no puede activarse.");
  }
  if (entry.availability === "disabled") reasons.push("Está deshabilitado en la plataforma.");
  for (const dep of entry.dependencies) {
    const d = byKey(ctx.catalog, dep);
    if (d && !d.is_core && !ctx.enabled.has(dep))
      reasons.push(`Requiere activar antes: ${d.name}.`);
  }
  return reasons;
}

/** Motivos por los que NO se puede desactivar el módulo (vacío = se puede). */
export function deactivationBlockers(key: string, ctx: ActivationContext): string[] {
  const entry = byKey(ctx.catalog, key);
  if (!entry) return ["El módulo no existe."];
  if (entry.is_core) return ["Es parte del núcleo y no puede desactivarse."];
  return ctx.catalog
    .filter((m) => ctx.enabled.has(m.key) && m.dependencies.includes(key))
    .map((m) => `«${m.name}» depende de este módulo: desactívelo primero.`);
}

/** Orden de activación que respeta las dependencias (para documentación y pruebas). */
export function activationOrder(catalog: readonly CatalogEntry[]): string[] {
  const out: string[] = [];
  const visit = (key: string, trail: string[] = []) => {
    if (out.includes(key)) return;
    if (trail.includes(key))
      throw new Error(`Dependencia circular: ${[...trail, key].join(" → ")}`);
    const m = byKey(catalog, key);
    for (const dep of m?.dependencies ?? []) visit(dep, [...trail, key]);
    out.push(key);
  };
  for (const m of catalog) visit(m.key);
  return out;
}
