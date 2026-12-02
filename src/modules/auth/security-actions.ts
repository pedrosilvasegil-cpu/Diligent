"use server";

import { createClient as createStatelessClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { getAccessState } from "@/lib/auth/access";
import { recordAuthEvent } from "@/lib/auth/events";
import { clearSession } from "@/lib/auth/session-cookie";
import { requireUser } from "@/lib/auth/user";
import { getPublicEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import {
  changePasswordSchema,
  emailChangeSchema,
  mfaUnenrollSchema,
  mfaVerifyEnrollmentSchema,
  profileSchema,
} from "./schemas";

/** Acciones de la página "Mi cuenta": perfil, contraseña, MFA y sesiones. */

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    "account.updateProfile",
    profileSchema,
    formDataToObject(formData),
    async ({ fullName }) => {
      const user = await requireUser();
      const supabase = await createClient();
      // Solo full_name y avatar_url son editables (privilegios por columna + RLS).
      const { error } = await supabase
        .from("profiles")
        .update({ full_name: fullName })
        .eq("id", user.id);
      if (error) throw error;
      revalidatePath("/cuenta", "layout");
    },
    "Perfil actualizado.",
  );
}

export async function requestEmailChange(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    "account.requestEmailChange",
    emailChangeSchema,
    formDataToObject(formData),
    async ({ email }) => {
      await requireUser();
      const supabase = await createClient();
      const { NEXT_PUBLIC_SITE_URL } = getPublicEnv();
      const { error } = await supabase.auth.updateUser(
        { email },
        { emailRedirectTo: `${NEXT_PUBLIC_SITE_URL}/auth/callback?next=/cuenta` },
      );
      if (error) {
        throw new AppError(
          error.code === "insufficient_aal"
            ? "Verifique primero su segundo factor."
            : "No fue posible solicitar el cambio de correo.",
          "VALIDATION",
        );
      }
      await recordAuthEvent(supabase, "email_change_requested");
    },
    "Enviamos enlaces de confirmación al correo actual y al nuevo. El cambio se aplica al confirmar ambos.",
  );
}

/**
 * Cambio de contraseña con verificación de la contraseña actual. La verificación
 * usa un cliente sin persistencia para no reemplazar la sesión (y su nivel aal2).
 */
export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    "account.changePassword",
    changePasswordSchema,
    formDataToObject(formData),
    async ({ current, password }) => {
      const user = await requireUser();
      if (!user.email) throw new AppError("Su cuenta no tiene correo asociado.", "VALIDATION");

      const env = getPublicEnv();
      const verifier = createStatelessClient<Database>(
        env.NEXT_PUBLIC_SUPABASE_URL,
        env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        {
          auth: { persistSession: false, autoRefreshToken: false },
        },
      );
      const { error: verifyError } = await verifier.auth.signInWithPassword({
        email: user.email,
        password: current,
      });
      if (verifyError) throw new AppError("La contraseña actual es incorrecta.", "UNAUTHENTICATED");
      await verifier.auth.signOut();

      const supabase = await createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        throw new AppError(
          error.code === "weak_password"
            ? "La contraseña es demasiado débil o aparece en filtraciones conocidas."
            : error.code === "same_password"
              ? "La nueva contraseña debe ser distinta de la actual."
              : error.code === "insufficient_aal"
                ? "Verifique primero su segundo factor."
                : "No fue posible cambiar la contraseña.",
          "VALIDATION",
        );
      }
      await recordAuthEvent(supabase, "password_changed", { metadata: { via: "account" } });
      // Cierra el resto de sesiones: un tercero con la contraseña anterior pierde el acceso.
      await supabase.auth.signOut({ scope: "others" });
    },
    "Contraseña actualizada. Se cerraron las demás sesiones.",
  );
}

// ---------------------------------------------------------------------------
// Autenticación multifactor (TOTP)
// ---------------------------------------------------------------------------

export interface MfaEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
}

/** Inicia el alta de un factor TOTP. Descarta altas anteriores sin verificar. */
export async function enrollMfa(): Promise<FormState<MfaEnrollment>> {
  return runAction("mfa.enroll", z.object({}), {}, async () => {
    await requireUser();
    const supabase = await createClient();

    const { data: existing } = await supabase.auth.mfa.listFactors();
    for (const factor of existing?.all ?? []) {
      if (factor.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      issuer: "Diligent",
      friendlyName: `Autenticador ${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`,
    });
    if (error || !data) {
      throw new AppError("No fue posible iniciar la activación del segundo factor.", "INTERNAL");
    }
    return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
  });
}

/** Confirma el alta con un primer código; la sesión pasa a aal2. */
export async function verifyMfaEnrollment(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "mfa.verifyEnrollment",
    mfaVerifyEnrollmentSchema,
    formDataToObject(formData),
    async ({ factorId, code }) => {
      await requireUser();
      const supabase = await createClient();
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (error) {
        await recordAuthEvent(supabase, "mfa_failed", {
          success: false,
          metadata: { stage: "enrollment" },
        });
        throw new AppError(
          "Código incorrecto. Verifique la hora de su dispositivo e intente de nuevo.",
          "VALIDATION",
        );
      }
      await recordAuthEvent(supabase, "mfa_enrolled");
      revalidatePath("/cuenta/seguridad");
    },
    "Autenticación en dos pasos activada.",
  );
}

/** Desactiva un factor. No permite quitar el último si el rol u organización exigen MFA. */
export async function unenrollMfa(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    "mfa.unenroll",
    mfaUnenrollSchema,
    formDataToObject(formData),
    async ({ factorId }) => {
      await requireUser();
      const supabase = await createClient();
      const [state, { data: factors }] = await Promise.all([
        getAccessState(),
        supabase.auth.mfa.listFactors(),
      ]);
      if (state.mfaRequired && (factors?.totp.length ?? 0) <= 1) {
        throw new AppError(
          "Su rol u organización exigen autenticación en dos pasos: no puede desactivarla.",
          "FORBIDDEN",
        );
      }
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        throw new AppError(
          error.code === "insufficient_aal"
            ? "Verifique su segundo factor en esta sesión antes de desactivarlo."
            : "No fue posible desactivar el factor.",
          "VALIDATION",
        );
      }
      await recordAuthEvent(supabase, "mfa_unenrolled");
      revalidatePath("/cuenta/seguridad");
    },
    "Autenticación en dos pasos desactivada.",
  );
}

// ---------------------------------------------------------------------------
// Sesiones
// ---------------------------------------------------------------------------

/** Cierra todas las sesiones excepto la actual. */
export async function signOutOtherSessions(): Promise<FormState> {
  return runAction(
    "account.signOutOthers",
    z.object({}),
    {},
    async () => {
      await requireUser();
      const supabase = await createClient();
      const { error } = await supabase.auth.signOut({ scope: "others" });
      if (error) throw new AppError("No fue posible cerrar las otras sesiones.", "INTERNAL");
      await recordAuthEvent(supabase, "sessions_revoked", { metadata: { scope: "others" } });
    },
    "Se cerraron las sesiones de los demás dispositivos.",
  );
}

/** Cierra todas las sesiones, incluida la actual. */
export async function signOutEverywhere() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) await recordAuthEvent(supabase, "sessions_revoked", { metadata: { scope: "global" } });
  await supabase.auth.signOut({ scope: "global" });
  await clearSession();
  redirect("/login");
}
