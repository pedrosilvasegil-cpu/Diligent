/**
 * Catálogo de permisos granulares "módulo.acción". Debe coincidir con la tabla
 * public.permissions (migración 20261202000800). Un permiso nuevo requiere
 * migración + entrada aquí (hay una prueba que compara ambos).
 *
 * Los permisos de plataforma (assignable = false, p. ej. platform.admin) existen
 * solo en la base de datos: ningún rol de empresa puede contenerlos.
 */
export const ACTIONS = [
  "view",
  "create",
  "edit",
  "delete",
  "evaluate",
  "approve",
  "export",
  "admin",
] as const;

export type PermissionAction = (typeof ACTIONS)[number];

export const ACTION_LABELS: Record<PermissionAction, string> = {
  view: "Visualizar",
  create: "Crear",
  edit: "Editar",
  delete: "Eliminar",
  evaluate: "Evaluar",
  approve: "Aprobar",
  export: "Exportar",
  admin: "Administrar",
};

/** Acciones válidas por módulo (la matriz de la interfaz muestra "—" para el resto). */
export const PERMISSION_MATRIX = {
  organization: ["view", "edit"],
  org_structure: ["view", "create", "edit", "delete"],
  members: ["view", "create", "edit", "admin"],
  roles: ["view", "create", "edit", "delete"],
  audit: ["view", "export"],
  third_parties: ["view", "create", "edit", "delete", "evaluate", "approve", "export", "admin"],
  documents: ["view", "create", "delete", "export"],
  questionnaires: ["view", "create", "edit", "delete", "approve"],
  risk: ["view", "edit", "approve", "admin"],
} as const satisfies Record<string, readonly PermissionAction[]>;

export type PermissionModule = keyof typeof PERMISSION_MATRIX;

export const PERMISSION_MODULE_LABELS: Record<PermissionModule, string> = {
  organization: "Empresa",
  org_structure: "Unidades y áreas",
  members: "Usuarios",
  roles: "Roles y permisos",
  audit: "Auditoría",
  third_parties: "Terceros",
  documents: "Documentos",
  questionnaires: "Cuestionarios",
  risk: "Evaluación de riesgos",
};

export type Permission = {
  [M in PermissionModule]: `${M}.${(typeof PERMISSION_MATRIX)[M][number]}`;
}[PermissionModule];

export const PERMISSIONS = (
  Object.entries(PERMISSION_MATRIX) as [PermissionModule, readonly PermissionAction[]][]
).flatMap(([module, actions]) => actions.map((action) => `${module}.${action}` as Permission));

export const SYSTEM_ROLES = {
  owner: "Propietario",
  admin: "Administrador empresarial",
  compliance_officer: "Oficial de cumplimiento",
  analyst: "Analista de cumplimiento",
  approver: "Aprobador",
  requester: "Solicitante",
  viewer: "Auditor / consulta",
} as const;

export type SystemRoleKey = keyof typeof SYSTEM_ROLES;

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

export function permissionKey(module: PermissionModule, action: PermissionAction): Permission {
  return `${module}.${action}` as Permission;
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
