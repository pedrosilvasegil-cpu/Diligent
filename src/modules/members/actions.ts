"use server";

import { revalidatePath } from "next/cache";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertPermission, getOrgContext } from "@/lib/auth/session";
import { AppError, NotFoundError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import {
  changeMemberRoleSchema,
  inviteMemberSchema,
  memberBusinessUnitsSchema,
  memberStatusSchema,
  resendInvitationSchema,
} from "./schemas";
import { inviteUserToOrganization, resendInvitation as resendInvitationEmail } from "./service";

export async function inviteMember(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "members.invite",
    inviteMemberSchema,
    { ...formDataToObject(formData), businessUnitIds: formData.getAll("businessUnitIds") },
    async (input) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "members.create");
      if (input.businessUnitIds.length) assertPermission(ctx, "members.edit");
      const supabase = await createClient();
      await inviteUserToOrganization(supabase, {
        organizationId: ctx.organization.id,
        email: input.email,
        fullName: input.fullName ?? null,
        roleId: input.roleId,
        businessUnitIds: input.businessUnitIds,
      });
      revalidatePath(`/empresa/${slug}/usuarios`);
    },
    "Invitación enviada.",
  );
}

export async function changeMemberRole(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "members.changeRole",
    changeMemberRoleSchema,
    formDataToObject(formData),
    async ({ membershipId, roleId }) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "members.admin");
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("memberships")
        .update({ role_id: roleId })
        .eq("id", membershipId)
        .eq("organization_id", ctx.organization.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError("La membresía no existe.");
      revalidatePath(`/empresa/${slug}/usuarios`);
    },
    "Rol actualizado.",
  );
}

export async function setMemberStatus(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "members.setStatus",
    memberStatusSchema,
    formDataToObject(formData),
    async ({ membershipId, status }) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "members.admin");
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("memberships")
        .update({ status })
        .eq("id", membershipId)
        .eq("organization_id", ctx.organization.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError("La membresía no existe.");
      revalidatePath(`/empresa/${slug}/usuarios`);
    },
    "Estado del usuario actualizado.",
  );
}

export async function resendInvitation(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "members.resendInvitation",
    resendInvitationSchema,
    formDataToObject(formData),
    async ({ membershipId }) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "members.create");
      const supabase = await createClient();
      const { data: membership, error } = await supabase
        .from("memberships")
        .select("id, status, user_id, profile:profiles!memberships_user_id_fkey(email, status)")
        .eq("id", membershipId)
        .eq("organization_id", ctx.organization.id)
        .maybeSingle();
      if (error) throw error;
      if (!membership?.profile) throw new NotFoundError("La membresía no existe.");
      if (membership.status !== "invited" || membership.profile.status !== "invited") {
        throw new AppError("El usuario ya aceptó su invitación.", "CONFLICT");
      }
      await resendInvitationEmail({
        organizationId: ctx.organization.id,
        email: membership.profile.email,
        userId: membership.user_id,
      });
    },
    "Invitación reenviada.",
  );
}

/** Reemplaza las unidades de negocio asociadas a un usuario de la empresa. */
export async function setMemberBusinessUnits(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "members.setBusinessUnits",
    memberBusinessUnitsSchema,
    {
      membershipId: formData.get("membershipId"),
      businessUnitIds: formData.getAll("businessUnitIds"),
    },
    async ({ membershipId, businessUnitIds }) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "members.edit");
      const supabase = await createClient();
      // La membresía debe pertenecer a la empresa del espacio de trabajo actual.
      const { data: membership, error } = await supabase
        .from("memberships")
        .select("id")
        .eq("id", membershipId)
        .eq("organization_id", ctx.organization.id)
        .maybeSingle();
      if (error) throw error;
      if (!membership) throw new NotFoundError("La membresía no existe.");

      const { data: current, error: currentError } = await supabase
        .from("membership_business_units")
        .select("business_unit_id")
        .eq("organization_id", ctx.organization.id)
        .eq("membership_id", membershipId);
      if (currentError) throw currentError;
      const have = new Set((current ?? []).map((r) => r.business_unit_id));
      const want = new Set(businessUnitIds);
      const remove = [...have].filter((id) => !want.has(id));
      const add = [...want].filter((id) => !have.has(id));

      if (remove.length) {
        const { error: delError } = await supabase
          .from("membership_business_units")
          .delete()
          .eq("organization_id", ctx.organization.id)
          .eq("membership_id", membershipId)
          .in("business_unit_id", remove);
        if (delError) throw delError;
      }
      if (add.length) {
        const { error: insError } = await supabase.from("membership_business_units").insert(
          add.map((businessUnitId) => ({
            organization_id: ctx.organization.id,
            membership_id: membershipId,
            business_unit_id: businessUnitId,
          })),
        );
        if (insError) throw insError;
      }
      revalidatePath(`/empresa/${slug}/usuarios`);
    },
    "Unidades de negocio actualizadas.",
  );
}
