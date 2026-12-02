import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { ForbiddenError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database";
import { requireAccess } from "./access";
import { getCurrentUser, requireUser } from "./user";

export { getCurrentUser, requireUser };
import { PermissionSet, type Permission } from "./permissions";

/**
 * Capa de autorización del servidor. Complementa (no reemplaza) a RLS:
 * - decide qué mostrar y a dónde redirigir;
 * - falla rápido con mensajes claros antes de tocar la base de datos.
 *
 * Las funciones están memorizadas por petición con React.cache.
 */

export const getCurrentProfile = cache(async () => {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  return data;
});

export const isPlatformAdmin = cache(async () => {
  const user = await getCurrentUser();
  if (!user) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("is_platform_admin");
  return !error && data === true;
});

/**
 * Para layouts/páginas del panel de superadministrador. Exige cuenta activa y
 * MFA (la base de datos solo reconoce al superadministrador con sesión aal2).
 */
export async function requirePlatformAdmin() {
  const { user, state } = await requireAccess();
  if (!state.isPlatformAdmin) redirect("/inicio");
  if (state.aal !== "aal2" || !(await isPlatformAdmin())) redirect("/mfa/verificar?next=/admin");
  return user;
}

/** Para Server Actions del superadministrador: lanza en lugar de redirigir. */
export async function assertPlatformAdmin() {
  const user = await getCurrentUser();
  if (!user || !(await isPlatformAdmin())) throw new ForbiddenError();
  return user;
}

export interface OrgContext {
  organization: Tables<"organizations">;
  permissions: PermissionSet;
  enabledModules: string[];
  userId: string;
  /** Clave del rol del usuario en esta empresa (null para el superadministrador). */
  roleKey: string | null;
}

/** Organizaciones activas a las que pertenece el usuario actual. */
export const getMyOrganizations = cache(async () => {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select(
      "status, organization:organizations!inner(id, name, slug, status), role:roles!inner(name)",
    )
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("created_at");
  if (error) throw error;
  return (data ?? []).filter((m) => m.organization.status === "active");
});

/**
 * Resuelve la organización por slug y los permisos del usuario en ella.
 * Responde 404 si no existe o no es accesible (no se revela su existencia).
 */
export const getOrgContext = cache(async (slug: string): Promise<OrgContext> => {
  const { user } = await requireAccess();
  const supabase = await createClient();

  const { data: organization } = await supabase
    .from("organizations")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (!organization) notFound();

  const [{ data: permissions }, { data: modules }, { data: membership }] = await Promise.all([
    supabase.rpc("my_org_permissions", { org_id: organization.id }),
    // Módulos EFECTIVOS: activos en la empresa y disponibles en la plataforma (la base de datos decide).
    supabase.rpc("org_enabled_modules", { org_id: organization.id }),
    supabase
      .from("memberships")
      .select("role:roles!inner(key)")
      .eq("organization_id", organization.id)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  return {
    organization,
    permissions: new PermissionSet(permissions ?? []),
    enabledModules: modules ?? [],
    userId: user.id,
    roleKey: membership?.role.key ?? null,
  };
});

/** Lanza ForbiddenError si falta el permiso (para Server Actions). */
export function assertPermission(ctx: OrgContext, permission: Permission) {
  if (!ctx.permissions.has(permission)) throw new ForbiddenError();
}

/** Lanza ForbiddenError si el módulo no está activo para la empresa (para Server Actions y rutas API). */
export function assertModule(ctx: OrgContext, moduleKey: string) {
  if (!ctx.enabledModules.includes(moduleKey)) {
    throw new ForbiddenError("El módulo no está activo para esta empresa.");
  }
}

/** Responde 404 si el módulo no está activo para la empresa (para páginas; no revela su existencia). */
export function requireModule(ctx: OrgContext, moduleKey: string) {
  if (!ctx.enabledModules.includes(moduleKey)) notFound();
}

/** Redirige al inicio de la organización si falta el permiso (para páginas). */
export function requirePermission(ctx: OrgContext, permission: Permission) {
  if (!ctx.permissions.has(permission)) redirect(`/empresa/${ctx.organization.slug}`);
}

/** Terceros a los que el usuario externo tiene acceso (portal de terceros). */
export const getMyThirdParties = cache(async () => {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_party_users")
    .select("third_party:third_parties!inner(id, name, status, organization_id)")
    .eq("user_id", user.id);
  if (error) throw error;
  return (data ?? []).map((row) => row.third_party);
});
