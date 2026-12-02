"use server";

import { redirect } from "next/navigation";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { logAuditEvent } from "@/lib/audit";
import { getPublicEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { newPasswordSchema, passwordResetSchema, safeRedirectPath, signInSchema } from "./schemas";

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  let destination = "/inicio";
  const result = await runAction(
    "auth.signIn",
    signInSchema,
    formDataToObject(formData),
    async (input) => {
      const supabase = await createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (error) throw new AppError("Correo o contraseña incorrectos.", "UNAUTHENTICATED");

      await supabase.rpc("accept_pending_invitations");
      await logAuditEvent(supabase, {
        organizationId: null,
        action: "auth.sign_in",
        entityType: "user",
      });
      destination = safeRedirectPath(input.next);
    },
  );
  if (!result.ok) return result;
  redirect(destination);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "auth.requestPasswordReset",
    passwordResetSchema,
    formDataToObject(formData),
    async ({ email }) => {
      const supabase = await createClient();
      const { NEXT_PUBLIC_SITE_URL } = getPublicEnv();
      // La respuesta es la misma exista o no la cuenta (evita enumeración de usuarios).
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${NEXT_PUBLIC_SITE_URL}/auth/callback?next=/actualizar-clave`,
      });
    },
    "Si la cuenta existe, recibirá un correo con instrucciones.",
  );
}

export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const result = await runAction(
    "auth.updatePassword",
    newPasswordSchema,
    formDataToObject(formData),
    async ({ password }) => {
      const supabase = await createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error)
        throw new AppError(
          "No fue posible actualizar la contraseña. Solicite un nuevo enlace.",
          "VALIDATION",
        );
      await supabase.rpc("accept_pending_invitations");
      await logAuditEvent(supabase, {
        organizationId: null,
        action: "auth.password_changed",
        entityType: "user",
      });
    },
  );
  if (!result.ok) return result;
  redirect("/inicio");
}
