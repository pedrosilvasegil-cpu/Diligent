/**
 * Registro de módulos de negocio del monolito modular.
 *
 * Cada módulo vive en src/modules/<carpeta> con la misma estructura:
 *   schemas.ts  → validación de entrada (Zod), sin dependencias de servidor
 *   queries.ts  → lecturas (server-only, cliente Supabase con RLS)
 *   service.ts  → reglas de negocio reutilizables (opcional)
 *   actions.ts  → Server Actions: validan, autorizan y delegan
 *   components/ → UI propia del módulo (opcional)
 *
 * La clave debe existir en la tabla public.modules.
 */
export interface ModuleDefinition {
  key: string;
  name: string;
  folder: string;
  status: "available" | "planned";
}

export const MODULES: readonly ModuleDefinition[] = [
  {
    key: "core",
    name: "Núcleo (usuarios, roles, configuración, auditoría)",
    folder: "organizations, members, audit",
    status: "available",
  },
  {
    key: "third_party_dd",
    name: "Debida diligencia de terceros",
    folder: "third-parties",
    status: "available",
  },
] as const;
