import type { PermissionSet } from "@/lib/auth/permissions";

interface RoleLike {
  key: string;
  permissions: readonly string[];
}

/**
 * Roles que un usuario puede asignar: ninguno con permisos que no posea y el rol
 * Propietario solo si es propietario. La base de datos (guard_membership_change)
 * aplica la misma regla; esto evita ofrecer opciones que serían rechazadas.
 */
export function assignableRoles<T extends RoleLike>(
  roles: readonly T[],
  held: PermissionSet,
  actorRoleKey: string | null,
): T[] {
  const heldKeys = new Set<string>(held.toArray());
  return roles.filter(
    (r) =>
      (r.key !== "owner" || actorRoleKey === "owner") &&
      r.permissions.every((p) => heldKeys.has(p)),
  );
}
