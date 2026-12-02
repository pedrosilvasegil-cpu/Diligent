"use server";

import { redirect } from "next/navigation";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { fetchAccessState } from "@/lib/auth/access";
import {
  describeRetry,
  getLockStatus,
  recordAuthEvent,
  recordSystemAuthEvent,
} from "@/lib/auth/events";
import { clearSession, startSession } from "@/lib/auth/session-cookie";
import { requireUser } from "@/lib/auth/user";
import { getPublicEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import {
  mfaChallengeSchema,
  newPasswordSchema,
  passwordResetSchema,
  safeRedirectPath,
  signInSchema,
} from "./schemas";

const BLOCKED_MESSAGE =
  "Su cuenta no está habilitada. Contacte al administrador de su organización.";

/**
 * Inicio de sesión con correo y contraseña.
 *
 * 1. Bloqueo temporal tras 5 intentos fallidos (por correo, 15 min).
 * 2. Contraseña incorrecta → mensaje genérico (sin revelar si la cuenta existe).
 * 3. Cuentas bloqueadas o inactivas se rechazan y se cierra la sesión.
 * 4. Se inicia la política de sesión y se deriva al segundo factor si corresponde.
 */
export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  let destination = "/inicio";
  const result = await runAction(
    "auth.signIn",
    signInSchema,
    formDataToObject(formData),
    async (input) => {
      const lock = await getLockStatus(input.email, "login");
      if (lock.locked) {
        throw new AppError(
          `Demasiados intentos fallidos. Intente nuevamente en ${describeRetry(lock.retryAfterSeconds)}.`,
          "FORBIDDEN",
        );
      }

      const supabase = await createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });
      if (error || !data.user) {
        await recordSystemAuthEvent({ type: "sign_in_failed", email: input.email, success: false });
        if ((await getLockStatus(input.email, "login")).locked) {
          await recordSystemAuthEvent({ type: "lockout", email: input.email, success: false });
        }
        throw new AppError("Correo o contraseña incorrectos.", "UNAUTHENTICATED");
      }

      const state = await fetchAccessState(supabase);
      if (state.status === "blocked" || state.status === "inactive") {
        await recordSystemAuthEvent({
          type: "sign_in_failed",
          userId: data.user.id,
          email: input.email,
          success: false,
          metadata: { reason: `account_${state.status}` },
        });
        await supabase.auth.signOut();
        throw new AppError(BLOCKED_MESSAGE, "FORBIDDEN");
      }

      await supabase.rpc("accept_pending_invitations");
      await recordAuthEvent(supabase, "sign_in", { metadata: { method: "password" } });
      await startSession(data.user.id);

      const next = safeRedirectPath(input.next);
      if (state.hasMfa) destination = `/mfa/verificar?next=${encodeURIComponent(next)}`;
      else if (state.mfaRequired) destination = "/cuenta/seguridad?mfa=obligatorio";
      else destination = next;
    },
  );
  if (!result.ok) return result;
  redirect(destination);
}

export async function signOut() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await recordAuthEvent(supabase, "sign_out");
  await supabase.auth.signOut();
  await clearSession();
  redirect("/login");
}

/** Segundo factor durante el inicio de sesión (la sesión pasa de aal1 a aal2). */
export async function verifyMfaChallenge(_prev: FormState, formData: FormData): Promise<FormState> {
  let destination = "/inicio";
  const result = await runAction(
    "mfa.challenge",
    mfaChallengeSchema,
    formDataToObject(formData),
    async (input) => {
      const user = await requireUser();
      const supabase = await createClient();

      if (user.email) {
        const lock = await getLockStatus(user.email, "mfa");
        if (lock.locked) {
          throw new AppError(
            `Demasiados códigos incorrectos. Intente nuevamente en ${describeRetry(lock.retryAfterSeconds)}.`,
            "FORBIDDEN",
          );
        }
      }

      const { data: factors } = await supabase.auth.mfa.listFactors();
      const factor = factors?.totp[0];
      if (!factor) throw new AppError("No tiene un segundo factor configurado.", "VALIDATION");

      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code: input.code,
      });
      if (error) {
        await recordAuthEvent(supabase, "mfa_failed", { success: false });
        throw new AppError(
          "Código incorrecto o vencido. Verifique la hora de su dispositivo.",
          "UNAUTHENTICATED",
        );
      }
      await recordAuthEvent(supabase, "mfa_verified");
      destination = safeRedirectPath(input.next);
    },
  );
  if (!result.ok) return result;
  redirect(destination);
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
      await recordSystemAuthEvent({ type: "password_reset_requested", email });
    },
    "Si la cuenta existe, recibirá un correo con instrucciones.",
  );
}

/** Define la contraseña tras una invitación o una recuperación. */
export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const result = await runAction(
    "auth.updatePassword",
    newPasswordSchema,
    formDataToObject(formData),
    async ({ password }) => {
      const user = await requireUser();
      const supabase = await createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        throw new AppError(
          error.code === "weak_password"
            ? "La contraseña es demasiado débil o aparece en filtraciones conocidas."
            : error.code === "insufficient_aal"
              ? "Verifique primero su segundo factor."
              : "No fue posible actualizar la contraseña. Solicite un nuevo enlace.",
          "VALIDATION",
        );
      }
      await supabase.rpc("accept_pending_invitations");
      await recordAuthEvent(supabase, "password_changed", {
        metadata: { via: "link", user: user.id },
      });
      // Cierra las demás sesiones: la contraseña anterior ya no es válida.
      await supabase.auth.signOut({ scope: "others" });
    },
  );
  if (!result.ok) return result;
  redirect("/inicio");
}
