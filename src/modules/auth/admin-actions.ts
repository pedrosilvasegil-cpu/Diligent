"use server";

import { revalidatePath } from "next/cache";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { recordSystemAuthEvent } from "@/lib/auth/events";
import { assertPlatformAdmin } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { accountStatusSchema, userIdSchema } from "./schemas";

/** Equivale a "para siempre" (100 años) en la API de Supabase Auth. */
const BAN_FOREVER = "876000h";

/**
 * Cambia el estado de una cuenta (superadministrador).
 * 1. La función de base de datos autoriza y registra el cambio (RLS deja de dar acceso de inmediato).
 * 2. Supabase Auth bloquea o desbloquea el inicio de sesión y la renovación de tokens.
 */
export async function setAccountStatus(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    "accounts.setStatus",
    accountStatusSchema,
    formDataToObject(formData),
    async ({ userId, status, reason }) => {
      await assertPlatformAdmin();
      const supabase = await createClient();
      const { error } = await supabase.rpc("set_account_status", {
        p_user_id: userId,
        p_status: status,
        p_reason: reason ?? null,
      });
      if (error) throw error;

      const { error: banError } = await createAdminClient().auth.admin.updateUserById(userId, {
        ban_duration: status === "active" ? "none" : BAN_FOREVER,
      });
      if (banError) {
        logger.error("accounts.ban_failed", { error: banError, userId, status });
        throw new AppError(
          "El estado se actualizó y el acceso a los datos ya está restringido, pero no se pudo bloquear el inicio de sesión. Reintente.",
          "INTERNAL",
        );
      }
      revalidatePath("/admin/usuarios");
    },
    "Estado de la cuenta actualizado.",
  );
}

/**
 * Restablece el MFA de un usuario que perdió su dispositivo (superadministrador).
 * El usuario deberá configurar un nuevo factor en su siguiente inicio de sesión.
 */
export async function resetUserMfa(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    "accounts.resetMfa",
    userIdSchema,
    formDataToObject(formData),
    async ({ userId }) => {
      const actor = await assertPlatformAdmin();
      if (actor.id === userId) {
        throw new AppError("No puede restablecer su propio segundo factor.", "FORBIDDEN");
      }
      const admin = createAdminClient();
      const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
      if (error)
        throw new AppError("No fue posible consultar los factores del usuario.", "INTERNAL");
      for (const factor of data.factors) {
        const { error: deleteError } = await admin.auth.admin.mfa.deleteFactor({
          id: factor.id,
          userId,
        });
        if (deleteError)
          throw new AppError("No fue posible eliminar un factor del usuario.", "INTERNAL");
      }
      await recordSystemAuthEvent({
        type: "mfa_reset",
        userId,
        metadata: { by: actor.id, factors: data.factors.length },
      });
      revalidatePath("/admin/usuarios");
    },
    "Segundo factor restablecido.",
  );
}
