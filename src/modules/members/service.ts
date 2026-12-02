import "server-only";
import { logAuditEvent } from "@/lib/audit";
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
  input: { organizationId: string; email: string; fullName: string | null; roleId: string },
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

  await logAuditEvent(supabase, {
    organizationId: input.organizationId,
    action: "members.invited",
    entityType: "memberships",
    entityId: membership.id,
    metadata: { email: input.email, new_user: isNewUser },
  });

  return { membershipId: membership.id, isNewUser };
}
