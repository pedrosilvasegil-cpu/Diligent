import type { Permission } from "@/lib/auth/permissions";
import { MODULES } from "@/modules/registry";

/**
 * Navegación de los tres entornos. Los íconos se referencian por nombre para
 * que la configuración sea serializable entre Server y Client Components.
 */
export type NavIcon =
  | "dashboard"
  | "building"
  | "users"
  | "shield"
  | "settings"
  | "history"
  | "handshake"
  | "file"
  | "layers"
  | "user"
  | "lock"
  | "activity"
  | "clipboard"
  | "chart";

export interface NavItem {
  title: string;
  href: string;
  icon: NavIcon;
  /** Permiso requerido en la organización (portal empresarial). */
  permission?: Permission;
  /** Módulo que debe estar activo para mostrar la opción. */
  module?: string;
  /** Coincidencia exacta de ruta para el estado activo. */
  exact?: boolean;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

export const adminNavigation: NavSection[] = [
  {
    items: [
      { title: "Resumen", href: "/admin", icon: "dashboard", exact: true },
      { title: "Organizaciones", href: "/admin/organizaciones", icon: "building" },
      { title: "Módulos", href: "/admin/modulos", icon: "layers" },
      { title: "Usuarios", href: "/admin/usuarios", icon: "users" },
      { title: "Auditoría global", href: "/admin/auditoria", icon: "history" },
      { title: "Eventos de acceso", href: "/admin/seguridad", icon: "activity" },
    ],
  },
];

/**
 * Menú del portal empresarial generado desde el registro de módulos
 * (src/modules/registry.ts): cada módulo aporta su sección. Luego
 * filterNavigation lo recorta según los módulos ACTIVOS de la empresa y los
 * permisos del usuario, de modo que agregar un módulo no exige tocar este archivo.
 */
export function organizationNavigation(slug: string): NavSection[] {
  const base = `/empresa/${slug}`;
  const sections: NavSection[] = [
    { items: [{ title: "Inicio", href: base, icon: "dashboard", exact: true }] },
  ];
  const ordered = [...MODULES].sort((a, b) => a.sortOrder - b.sortOrder);
  // Los módulos de negocio van antes que la administración del núcleo.
  const business = ordered.filter((m) => !m.isCore && m.menu);
  const core = ordered.filter((m) => m.isCore && m.menu);
  for (const mod of [...business, ...core]) {
    if (!mod.menu) continue;
    sections.push({
      title: mod.menu.section,
      items: mod.menu.items.map((item) => ({
        title: item.title,
        href: `${base}/${item.path}`,
        icon: item.icon,
        permission: item.permission,
        module: mod.key,
      })),
    });
  }
  return sections;
}

export const portalNavigation: NavSection[] = [
  {
    items: [{ title: "Mis solicitudes", href: "/portal", icon: "file", exact: true }],
  },
];

/** Filtra la navegación según permisos y módulos activos del usuario. */
export function filterNavigation(
  sections: NavSection[],
  can: (permission: Permission) => boolean,
  enabledModules: readonly string[],
): NavSection[] {
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (item) =>
          (!item.permission || can(item.permission)) &&
          (!item.module || enabledModules.includes(item.module)),
      ),
    }))
    .filter((section) => section.items.length > 0);
}

export const accountNavigation: NavSection[] = [
  {
    items: [
      { title: "Perfil", href: "/cuenta", icon: "user", exact: true },
      { title: "Seguridad", href: "/cuenta/seguridad", icon: "lock" },
    ],
  },
  { items: [{ title: "Volver a mi espacio", href: "/inicio", icon: "dashboard", exact: true }] },
];
