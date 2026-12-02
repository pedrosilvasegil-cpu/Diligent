import type { NavIcon } from "@/config/navigation";
import type { Permission } from "@/lib/auth/permissions";

/**
 * REGISTRO DE MÓDULOS (lado del código).
 *
 * Es el único archivo que hay que tocar en el código para incorporar un módulo
 * (ver docs/MODULES.md): de aquí salen el menú lateral y las comprobaciones de
 * ruta. Su par en base de datos es la tabla `public.modules` (catálogo, disponibilidad
 * y activación por empresa), que se siembra en una migración. Una prueba
 * (`registry.test.ts`) compara ambos y falla si se desalinean.
 *
 * Disponibilidad:
 *  - available      implementado; se puede activar por empresa.
 *  - in_development aún no implementado; NO se puede activar en producción.
 *  - disabled       retirado de la plataforma (ninguna empresa lo usa).
 */
export type ModuleAvailability = "available" | "in_development" | "disabled";

export interface ModuleNavItem {
  title: string;
  /** Segmento de ruta bajo /empresa/<slug>/ ("" = raíz del módulo). */
  path: string;
  icon: NavIcon;
  permission: Permission;
}

export interface ModuleDefinition {
  key: string;
  name: string;
  description: string;
  icon: NavIcon;
  /** Segmento de ruta bajo /empresa/<slug>/ (null = sin pantalla propia). */
  route: string | null;
  version: string;
  availability: ModuleAvailability;
  dependencies: string[];
  /** Permisos que gobiernan el módulo (módulo.acción). */
  permissions: Permission[];
  isCore: boolean;
  /** Orden en el catálogo y en el menú. */
  sortOrder: number;
  /** Carpeta(s) en src/modules. */
  folder: string;
  /** Sección del menú lateral y entradas que aporta. */
  menu: { section: string; items: ModuleNavItem[] } | null;
}

export const MODULES: readonly ModuleDefinition[] = [
  {
    key: "core",
    name: "Núcleo",
    description: "Usuarios, roles, configuración y auditoría.",
    icon: "building",
    route: null,
    version: "1.0.0",
    availability: "available",
    dependencies: [],
    permissions: [
      "organization.view",
      "organization.edit",
      "org_structure.view",
      "org_structure.create",
      "org_structure.edit",
      "org_structure.delete",
      "members.view",
      "members.create",
      "members.edit",
      "members.admin",
      "roles.view",
      "roles.create",
      "roles.edit",
      "roles.delete",
      "audit.view",
      "audit.export",
    ],
    isCore: true,
    sortOrder: 0,
    folder: "organizations, members, roles, structure, audit, auth",
    menu: {
      section: "Administración",
      items: [
        { title: "Usuarios", path: "usuarios", icon: "users", permission: "members.view" },
        {
          title: "Unidades y áreas",
          path: "estructura",
          icon: "layers",
          permission: "org_structure.view",
        },
        { title: "Roles y permisos", path: "roles", icon: "shield", permission: "roles.view" },
        { title: "Auditoría", path: "auditoria", icon: "history", permission: "audit.view" },
        {
          title: "Configuración",
          path: "configuracion",
          icon: "settings",
          permission: "organization.view",
        },
      ],
    },
  },
  {
    key: "third_party_dd",
    name: "Debida diligencia de terceros",
    description:
      "Gestión de terceros (registro, personas vinculadas, evaluaciones, documentos, importación) y debida diligencia.",
    icon: "handshake",
    route: "terceros",
    version: "0.2.0",
    availability: "available",
    dependencies: ["core"],
    permissions: [
      "third_parties.view",
      "third_parties.create",
      "third_parties.edit",
      "third_parties.delete",
      "third_parties.evaluate",
      "third_parties.approve",
      "third_parties.export",
      "third_parties.admin",
      "documents.view",
      "documents.create",
      "documents.delete",
      "documents.export",
    ],
    isCore: false,
    sortOrder: 10,
    folder: "third-parties",
    menu: {
      section: "Debida diligencia",
      items: [
        {
          title: "Terceros",
          path: "terceros",
          icon: "handshake",
          permission: "third_parties.view",
        },
      ],
    },
  },
  {
    key: "questionnaires",
    name: "Cuestionarios de debida diligencia",
    description:
      "Constructor de cuestionarios de debida diligencia: secciones, preguntas, puntajes, reglas condicionales y versiones inmutables.",
    icon: "clipboard",
    route: "cuestionarios",
    version: "0.1.0",
    availability: "available",
    dependencies: ["third_party_dd"],
    permissions: [
      "questionnaires.view",
      "questionnaires.create",
      "questionnaires.edit",
      "questionnaires.delete",
      "questionnaires.approve",
    ],
    isCore: false,
    sortOrder: 20,
    folder: "questionnaires",
    menu: {
      section: "Debida diligencia",
      items: [
        {
          title: "Cuestionarios",
          path: "cuestionarios",
          icon: "clipboard",
          permission: "questionnaires.view",
        },
      ],
    },
  },
  {
    key: "risk_engine",
    name: "Evaluación de riesgos",
    description:
      "Motor configurable de calificación de riesgo: metodología versionada por empresa, resultado explicable y aprobación justificada del oficial de cumplimiento.",
    icon: "activity",
    route: "riesgo",
    version: "0.1.0",
    availability: "available",
    dependencies: ["questionnaires"],
    permissions: ["risk.view", "risk.edit", "risk.approve", "risk.admin"],
    isCore: false,
    sortOrder: 25,
    folder: "risk",
    menu: {
      section: "Debida diligencia",
      items: [
        {
          title: "Evaluaciones de riesgo",
          path: "riesgo",
          icon: "activity",
          permission: "risk.view",
        },
        {
          title: "Metodología de riesgo",
          path: "riesgo/metodologia",
          icon: "settings",
          permission: "risk.view",
        },
      ],
    },
  },
  {
    key: "reports",
    name: "Reportes y tableros",
    description: "Indicadores y reportes del programa de cumplimiento.",
    icon: "chart",
    route: "reportes",
    version: "0.0.0",
    availability: "in_development",
    dependencies: ["third_party_dd"],
    permissions: [],
    isCore: false,
    sortOrder: 30,
    folder: "(pendiente)",
    menu: null,
  },
] as const;

export function getModuleDefinition(key: string): ModuleDefinition | undefined {
  return MODULES.find((m) => m.key === key);
}

/** Módulo (clave) que gobierna un segmento de ruta de /empresa/<slug>/<segmento>. */
export function moduleForRoute(segment: string): string | undefined {
  return MODULES.find((m) => m.route === segment || m.menu?.items.some((i) => i.path === segment))
    ?.key;
}
