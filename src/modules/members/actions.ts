"use server";

import { revalidatePath } from "next/cache";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertPermission, getOrgContext } from "@/lib/auth/session";
import { AppError, NotFoundError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import {
  changeMemberRoleSchema,
  inviteMemberSchema,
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
    formDataToObject(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "members.manage");
      const supabase = await createClient();
      await inviteUserToOrganization(supabase, {
        organizationId: ctx.organization.id,
        email: input.email,
        fullName: input.fullName ?? null,
        roleId: input.roleId,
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
      assertPermission(ctx, "members.manage");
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
      assertPermission(ctx, "members.manage");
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
      assertPermission(ctx, "members.manage");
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
