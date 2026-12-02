import type { Permission } from "@/lib/auth/permissions";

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
  | "activity";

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
      { title: "Usuarios", href: "/admin/usuarios", icon: "users" },
      { title: "Auditoría global", href: "/admin/auditoria", icon: "history" },
      { title: "Eventos de acceso", href: "/admin/seguridad", icon: "activity" },
    ],
  },
];

export function organizationNavigation(slug: string): NavSection[] {
  const base = `/empresa/${slug}`;
  return [
    {
      items: [{ title: "Inicio", href: base, icon: "dashboard", exact: true }],
    },
    {
      title: "Debida diligencia",
      items: [
        {
          title: "Terceros",
          href: `${base}/terceros`,
          icon: "handshake",
          permission: "third_parties.view",
          module: "third_party_dd",
        },
      ],
    },
    {
      title: "Administración",
      items: [
        { title: "Usuarios", href: `${base}/usuarios`, icon: "users", permission: "members.view" },
        {
          title: "Unidades y áreas",
          href: `${base}/estructura`,
          icon: "layers",
          permission: "org_structure.view",
        },
        {
          title: "Roles y permisos",
          href: `${base}/roles`,
          icon: "shield",
          permission: "roles.view",
        },
        {
          title: "Auditoría",
          href: `${base}/auditoria`,
          icon: "history",
          permission: "audit.view",
        },
        {
          title: "Configuración",
          href: `${base}/configuracion`,
          icon: "settings",
          permission: "organization.view",
        },
      ],
    },
  ];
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
