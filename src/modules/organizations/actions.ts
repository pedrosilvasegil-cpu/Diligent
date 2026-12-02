"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { redirect } from "next/navigation";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertPermission, assertPlatformAdmin, getOrgContext } from "@/lib/auth/session";
import { AppError, NotFoundError } from "@/lib/errors";
import { detectImageType, MAX_LOGO_BYTES } from "@/lib/image-type";
import { createClient } from "@/lib/supabase/server";
import { activationBlockers, deactivationBlockers } from "@/modules/module-rules";
import { inviteUserToOrganization } from "@/modules/members/service";
import {
  adminUpdateOrganizationSchema,
  createOrganizationSchema,
  organizationModuleSchema,
  organizationSettingsSchema,
  organizationStatusSchema,
  primaryAdminSchema,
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
          max_users: input.maxUsers ?? null,
          max_storage_mb: input.maxStorageMb ?? null,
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
        const { membershipId } = await inviteUserToOrganization(supabase, {
          organizationId: organization.id,
          email: input.ownerEmail,
          fullName: input.ownerName ?? null,
          roleId: ownerRole.id,
        });
        // El propietario invitado queda como administrador principal.
        const { data: membership, error: membershipError } = await supabase
          .from("memberships")
          .select("user_id")
          .eq("id", membershipId)
          .single();
        if (membershipError) throw membershipError;
        const { error: adminError } = await supabase
          .from("organizations")
          .update({ primary_admin_id: membership.user_id })
          .eq("id", organization.id);
        if (adminError) throw adminError;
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
    async ({ organizationId, status, reason }) => {
      await assertPlatformAdmin();
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("organizations")
        .update({ status, suspension_reason: status === "suspended" ? (reason ?? null) : null })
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

/** Superadministrador: datos generales y límites de usuarios y almacenamiento. */
export async function updateOrganizationByAdmin(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "organizations.adminUpdate",
    adminUpdateOrganizationSchema,
    formDataToObject(formData),
    async (input) => {
      await assertPlatformAdmin();
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("organizations")
        .update({
          name: input.name,
          legal_name: input.legalName ?? null,
          tax_id: input.taxId ?? null,
          country: input.country ?? null,
          max_users: input.maxUsers ?? null,
          max_storage_mb: input.maxStorageMb ?? null,
        })
        .eq("id", input.organizationId)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError();
      revalidatePath(`/admin/organizaciones/${input.organizationId}`);
      revalidatePath("/admin/organizaciones");
    },
    "Organización actualizada.",
  );
}

/** Superadministrador: designa al administrador principal (propietario o administrador de la empresa). */
export async function setPrimaryAdmin(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    "organizations.setPrimaryAdmin",
    primaryAdminSchema,
    formDataToObject(formData),
    async ({ organizationId, userId }) => {
      await assertPlatformAdmin();
      const supabase = await createClient();
      // La base de datos valida que sea miembro con rol Propietario o Administrador.
      const { data, error } = await supabase
        .from("organizations")
        .update({ primary_admin_id: userId })
        .eq("id", organizationId)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError();
      revalidatePath(`/admin/organizaciones/${organizationId}`);
      revalidatePath("/admin/organizaciones");
    },
    "Administrador principal asignado.",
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
      // Reglas de activación (dependencias, disponibilidad, núcleo): se explican aquí con
      // claridad y la base de datos las vuelve a exigir (guard_org_module_change).
      const [{ data: catalog }, { data: current }, { data: allow }] = await Promise.all([
        supabase.from("modules").select("key, name, is_core, availability, dependencies"),
        supabase
          .from("organization_modules")
          .select("module_key")
          .eq("organization_id", organizationId)
          .eq("enabled", true),
        supabase.rpc("modules_allow_in_development"),
      ]);
      const rulesContext = {
        catalog: catalog ?? [],
        enabled: new Set((current ?? []).map((m) => m.module_key)),
        allowInDevelopment: allow === true,
      };
      const blockers = enabled
        ? activationBlockers(moduleKey, rulesContext)
        : deactivationBlockers(moduleKey, rulesContext);
      if (blockers.length) throw new AppError(blockers.join(" "), "CONFLICT");

      const { error } = await supabase
        .from("organization_modules")
        .upsert({ organization_id: organizationId, module_key: moduleKey, enabled });
      if (error) throw error;
      revalidatePath(`/admin/organizaciones/${organizationId}`);
      revalidatePath("/admin/modulos");
    },
    "Módulo actualizado.",
  );
}

/** Portal empresarial: datos generales de la empresa (requiere organization.edit). */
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
      assertPermission(ctx, "organization.edit");
      const supabase = await createClient();
      const { error } = await supabase
        .from("organizations")
        .update({
          name: input.name,
          legal_name: input.legalName ?? null,
          tax_id: input.taxId ?? null,
          tax_id_type: input.taxIdType ?? null,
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
      assertPermission(ctx, "organization.edit");
      const supabase = await createClient();
      const { error } = await supabase
        .from("organization_settings")
        .update({
          timezone: input.timezone,
          date_format: input.dateFormat,
          currency: input.currency,
          fiscal_year_start_month: input.fiscalYearStartMonth,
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

/** Sube o reemplaza el logo de la empresa (bucket privado org-logos, ruta {organization_id}/…). */
export async function uploadOrganizationLogo(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "organizations.uploadLogo",
    z.object({ logo: z.instanceof(File, { message: "Seleccione una imagen" }) }),
    { logo: formData.get("logo") },
    async ({ logo }) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "organization.edit");
      if (logo.size === 0) throw new AppError("Seleccione una imagen.", "VALIDATION");
      if (logo.size > MAX_LOGO_BYTES) {
        throw new AppError("El logo no puede superar los 2 MB.", "VALIDATION");
      }
      const bytes = new Uint8Array(await logo.arrayBuffer());
      const kind = detectImageType(bytes);
      if (!kind) throw new AppError("Use una imagen PNG, JPG o WebP.", "VALIDATION");

      const supabase = await createClient();
      const path = `${ctx.organization.id}/logo-${Date.now()}.${kind.ext}`;
      const { error: uploadError } = await supabase.storage
        .from("org-logos")
        .upload(path, bytes, { contentType: kind.mime, upsert: false });
      if (uploadError) throw uploadError;

      const previous = ctx.organization.logo_path;
      const { error } = await supabase
        .from("organizations")
        .update({ logo_path: path })
        .eq("id", ctx.organization.id);
      if (error) {
        await supabase.storage.from("org-logos").remove([path]);
        throw error;
      }
      if (previous) await supabase.storage.from("org-logos").remove([previous]);
      revalidatePath(`/empresa/${slug}`, "layout");
    },
    "Logo actualizado.",
  );
}

export async function removeOrganizationLogo(slug: string): Promise<FormState> {
  return runAction(
    "organizations.removeLogo",
    z.object({}),
    {},
    async () => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "organization.edit");
      const previous = ctx.organization.logo_path;
      const supabase = await createClient();
      const { error } = await supabase
        .from("organizations")
        .update({ logo_path: null })
        .eq("id", ctx.organization.id);
      if (error) throw error;
      if (previous) await supabase.storage.from("org-logos").remove([previous]);
      revalidatePath(`/empresa/${slug}`, "layout");
    },
    "Logo eliminado.",
  );
}
