import "server-only";
import { logAuditEvent } from "@/lib/audit";
import { recordSystemAuthEvent } from "@/lib/auth/events";
import { getPublicEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ServerSupabaseClient } from "@/lib/supabase/server";

/**
 * Invita a un usuario a una organización.
 *
 * - La autorización la verifica el llamador (acción) y la reconfirma RLS al
 *   insertar la membresía con el cliente del usuario.
 * - El cliente admin (service role) se usa SOLO para Supabase Auth Admin:
 *   buscar la cuenta por correo y enviar la invitación.
 */
export async function inviteUserToOrganization(
  supabase: ServerSupabaseClient,
  input: {
    organizationId: string;
    email: string;
    fullName: string | null;
    roleId: string;
    businessUnitIds?: string[];
  },
) {
  const admin = createAdminClient();
  const { NEXT_PUBLIC_SITE_URL } = getPublicEnv();

  const { data: existing, error: lookupError } = await admin
    .from("profiles")
    .select("id")
    .eq("email", input.email)
    .maybeSingle();
  if (lookupError) throw lookupError;

  let userId = existing?.id;
  const isNewUser = !userId;

  if (!userId) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(input.email, {
      data: input.fullName ? { full_name: input.fullName } : undefined,
      redirectTo: `${NEXT_PUBLIC_SITE_URL}/auth/callback?next=/actualizar-clave`,
    });
    if (error || !data.user) {
      throw new AppError(
        "No fue posible enviar la invitación. Verifique el correo e intente de nuevo.",
        "INTERNAL",
      );
    }
    userId = data.user.id;
  }

  const { data: membership, error } = await supabase
    .from("memberships")
    .insert({
      organization_id: input.organizationId,
      user_id: userId,
      role_id: input.roleId,
      status: isNewUser ? "invited" : "active",
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505")
      throw new AppError("El usuario ya pertenece a la organización.", "CONFLICT");
    throw error;
  }

  if (input.businessUnitIds?.length) {
    // Las claves compuestas rechazan unidades de otra empresa.
    const { error: unitsError } = await supabase.from("membership_business_units").insert(
      input.businessUnitIds.map((businessUnitId) => ({
        organization_id: input.organizationId,
        membership_id: membership.id,
        business_unit_id: businessUnitId,
      })),
    );
    if (unitsError) throw unitsError;
  }

  await logAuditEvent(supabase, {
    organizationId: input.organizationId,
    action: "members.invited",
    entityType: "memberships",
    entityId: membership.id,
    metadata: { email: input.email, new_user: isNewUser },
  });

  await recordSystemAuthEvent({
    type: "invitation_sent",
    userId,
    email: input.email,
    metadata: { organization_id: input.organizationId, new_user: isNewUser },
  });

  return { membershipId: membership.id, isNewUser };
}

/** Reenvía la invitación a un usuario cuya cuenta sigue en estado "invitado". */
export async function resendInvitation(input: {
  organizationId: string;
  email: string;
  userId: string;
}) {
  const admin = createAdminClient();
  const { NEXT_PUBLIC_SITE_URL } = getPublicEnv();
  const { error } = await admin.auth.admin.inviteUserByEmail(input.email, {
    redirectTo: `${NEXT_PUBLIC_SITE_URL}/auth/callback?next=/actualizar-clave`,
  });
  if (error) {
    throw new AppError(
      "No fue posible reenviar la invitación. Es posible que el usuario ya la haya aceptado.",
      "INTERNAL",
    );
  }
  await recordSystemAuthEvent({
    type: "invitation_sent",
    userId: input.userId,
    email: input.email,
    metadata: { organization_id: input.organizationId, resent: true },
  });
}
