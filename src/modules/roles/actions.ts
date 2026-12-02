"use server";

import { revalidatePath } from "next/cache";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertPermission, getOrgContext } from "@/lib/auth/session";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import {
  customRoleKey,
  deleteRoleSchema,
  duplicateRoleSchema,
  roleInputSchema,
  updateRoleSchema,
} from "./schemas";

type Ctx = Awaited<ReturnType<typeof getOrgContext>>;

/** Respuesta rápida y clara; la base de datos aplica la misma regla (validate_role_permissions). */
function assertCanGrant(ctx: Ctx, permissions: readonly string[]) {
  const missing = permissions.find((p) => !ctx.permissions.toArray().includes(p as never));
  if (missing) {
    throw new ForbiddenError(`No puede otorgar el permiso «${missing}» porque usted no lo posee.`);
  }
}

function fromForm(formData: FormData) {
  return { ...formDataToObject(formData), permissions: formData.getAll("permissions") };
}

export async function createRole(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "roles.create",
    roleInputSchema,
    fromForm(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "roles.create");
      assertCanGrant(ctx, input.permissions);
      const supabase = await createClient();
      const { error } = await supabase.from("roles").insert({
        organization_id: ctx.organization.id,
        key: customRoleKey(),
        name: input.name,
        description: input.description ?? null,
        permissions: input.permissions,
        is_system: false,
      });
      if (error) throw error;
      revalidatePath(`/empresa/${slug}/roles`);
    },
    "Rol creado.",
  );
}

export async function updateRole(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "roles.update",
    updateRoleSchema,
    fromForm(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "roles.edit");
      assertCanGrant(ctx, input.permissions);
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("roles")
        .update({
          name: input.name,
          description: input.description ?? null,
          permissions: input.permissions,
        })
        .eq("id", input.roleId)
        .eq("organization_id", ctx.organization.id)
        .eq("is_system", false)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError("El rol no existe o es un rol de sistema.");
      revalidatePath(`/empresa/${slug}/roles`);
      // Los permisos efectivos de los usuarios cambian: las páginas se recalculan.
      revalidatePath(`/empresa/${slug}`, "layout");
    },
    "Rol actualizado.",
  );
}

export async function deleteRole(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "roles.delete",
    deleteRoleSchema,
    formDataToObject(formData),
    async ({ roleId }) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "roles.delete");
      const supabase = await createClient();
      const { count } = await supabase
        .from("memberships")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", ctx.organization.id)
        .eq("role_id", roleId);
      if (count) {
        throw new ForbiddenError(
          `El rol está asignado a ${count} usuario(s). Reasígnelos antes de eliminarlo.`,
        );
      }
      const { data, error } = await supabase
        .from("roles")
        .delete()
        .eq("id", roleId)
        .eq("organization_id", ctx.organization.id)
        .eq("is_system", false)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError("El rol no existe o es un rol de sistema.");
      revalidatePath(`/empresa/${slug}/roles`);
    },
    "Rol eliminado.",
  );
}

/** Crea un rol personalizado a partir de cualquier rol (incluidos los de sistema). */
export async function duplicateRole(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "roles.duplicate",
    duplicateRoleSchema,
    formDataToObject(formData),
    async ({ roleId }) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "roles.create");
      const supabase = await createClient();
      const { data: source, error } = await supabase
        .from("roles")
        .select("name, description, permissions")
        .eq("id", roleId)
        .eq("organization_id", ctx.organization.id)
        .maybeSingle();
      if (error) throw error;
      if (!source) throw new NotFoundError("El rol no existe.");
      // Solo se copian los permisos que quien duplica posee: nunca se amplía su alcance.
      const granted = source.permissions.filter((p) =>
        ctx.permissions.toArray().includes(p as never),
      );
      const { error: insertError } = await supabase.from("roles").insert({
        organization_id: ctx.organization.id,
        key: customRoleKey(),
        name: `${source.name} (copia)`.slice(0, 80),
        description: source.description,
        permissions: granted,
        is_system: false,
      });
      if (insertError) throw insertError;
      revalidatePath(`/empresa/${slug}/roles`);
    },
    "Rol duplicado.",
  );
}
