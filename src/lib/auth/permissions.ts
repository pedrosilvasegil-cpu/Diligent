/**
 * Catálogo de permisos. Debe coincidir con la tabla public.permissions
 * (migración 20261202000200). Un permiso nuevo requiere migración + entrada aquí.
 */
export const PERMISSIONS = [
  "organization.read",
  "organization.manage",
  "members.read",
  "members.manage",
  "roles.manage",
  "audit.read",
  "third_parties.read",
  "third_parties.manage",
  "documents.read",
  "documents.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const SYSTEM_ROLES = {
  owner: "Propietario",
  admin: "Administrador",
  compliance_officer: "Oficial de cumplimiento",
  analyst: "Analista",
  viewer: "Consulta",
} as const;

export type SystemRoleKey = keyof typeof SYSTEM_ROLES;

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

/** Conjunto de permisos efectivos del usuario en una organización. */
export class PermissionSet {
  private readonly set: ReadonlySet<Permission>;

  constructor(permissions: readonly string[]) {
    this.set = new Set(permissions.filter(isPermission));
  }

  has(permission: Permission): boolean {
    return this.set.has(permission);
  }

  hasAll(permissions: readonly Permission[]): boolean {
    return permissions.every((p) => this.set.has(p));
  }

  hasAny(permissions: readonly Permission[]): boolean {
    return permissions.some((p) => this.set.has(p));
  }

  toArray(): Permission[] {
    return [...this.set];
  }
}
