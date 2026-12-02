"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertPermission, assertPlatformAdmin, getOrgContext } from "@/lib/auth/session";
import { NotFoundError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { inviteUserToOrganization } from "@/modules/members/service";
import {
  createOrganizationSchema,
  organizationModuleSchema,
  organizationSettingsSchema,
  organizationStatusSchema,
  updateOrganizationProfileSchema,
} from "./schemas";

/** Superadministrador: crea una empresa cliente y, opcionalmente, invita a su propietario. */
export async function createOrganization(
  _prev: FormState<{ id: string }>,
  formData: FormData,
): Promise<FormState<{ id: string }>> {
  const result = await runAction(
    "organizations.create",
    createOrganizationSchema,
    formDataToObject(formData),
    async (input) => {
      await assertPlatformAdmin();
      const supabase = await createClient();
      const { data: organization, error } = await supabase
        .from("organizations")
        .insert({
          name: input.name,
          slug: input.slug,
          legal_name: input.legalName ?? null,
          tax_id: input.taxId ?? null,
          country: input.country ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;

      if (input.ownerEmail) {
        const { data: ownerRole, error: roleError } = await supabase
          .from("roles")
          .select("id")
          .eq("organization_id", organization.id)
          .eq("key", "owner")
          .single();
        if (roleError) throw roleError;
        await inviteUserToOrganization(supabase, {
          organizationId: organization.id,
          email: input.ownerEmail,
          fullName: input.ownerName ?? null,
          roleId: ownerRole.id,
        });
      }
      return { id: organization.id };
    },
  );

  if (!result.ok) return result;
  revalidatePath("/admin/organizaciones");
  redirect(`/admin/organizaciones/${result.data.id}`);
}

export async function setOrganizationStatus(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "organizations.setStatus",
    organizationStatusSchema,
    formDataToObject(formData),
    async ({ organizationId, status }) => {
      await assertPlatformAdmin();
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("organizations")
        .update({ status })
        .eq("id", organizationId)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError();
      revalidatePath(`/admin/organizaciones/${organizationId}`);
      revalidatePath("/admin/organizaciones");
    },
    "Estado actualizado.",
  );
}

export async function setOrganizationModule(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "organizations.setModule",
    organizationModuleSchema,
    formDataToObject(formData),
    async ({ organizationId, moduleKey, enabled }) => {
      await assertPlatformAdmin();
      const supabase = await createClient();
      const { error } = await supabase
        .from("organization_modules")
        .upsert({ organization_id: organizationId, module_key: moduleKey, enabled });
      if (error) throw error;
      revalidatePath(`/admin/organizaciones/${organizationId}`);
    },
    "Módulo actualizado.",
  );
}

/** Portal empresarial: datos generales de la empresa (requiere organization.manage). */
export async function updateOrganizationProfile(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "organizations.updateProfile",
    updateOrganizationProfileSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      if (ctx.organization.id !== input.organizationId) throw new NotFoundError();
      assertPermission(ctx, "organization.manage");
      const supabase = await createClient();
      const { error } = await supabase
        .from("organizations")
        .update({
          name: input.name,
          legal_name: input.legalName ?? null,
          tax_id: input.taxId ?? null,
          country: input.country ?? null,
        })
        .eq("id", input.organizationId);
      if (error) throw error;
      revalidatePath(`/empresa/${slug}`, "layout");
    },
    "Datos de la empresa guardados.",
  );
}

export async function updateOrganizationSettings(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "organizations.updateSettings",
    organizationSettingsSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      if (ctx.organization.id !== input.organizationId) throw new NotFoundError();
      assertPermission(ctx, "organization.manage");
      const supabase = await createClient();
      const { error } = await supabase
        .from("organization_settings")
        .update({
          timezone: input.timezone,
          primary_color: input.primaryColor ?? null,
          require_mfa: input.requireMfa,
        })
        .eq("organization_id", input.organizationId);
      if (error) throw error;
      revalidatePath(`/empresa/${slug}/configuracion`);
    },
    "Configuración guardada.",
  );
}
