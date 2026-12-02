import "server-only";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ServerSupabaseClient } from "@/lib/supabase/server";
import type { Enums, Json } from "@/types/database";
import { getRequestMeta } from "./request-meta";

export type AuthEventType = Enums<"auth_event_type">;

/**
 * Registra un evento del usuario autenticado (cliente con su sesión; RLS y la
 * función log_auth_event fijan el user_id). Un fallo se registra en el log pero
 * no interrumpe la operación del usuario.
 */
export async function recordAuthEvent(
  supabase: ServerSupabaseClient,
  type: AuthEventType,
  options: { success?: boolean; metadata?: Record<string, Json> } = {},
) {
  try {
    const meta = await getRequestMeta();
    const { error } = await supabase.rpc("log_auth_event", {
      p_event_type: type,
      p_success: options.success ?? true,
      p_ip: meta.ip,
      p_user_agent: meta.userAgent,
      p_metadata: options.metadata ?? {},
    });
    if (error) logger.error("auth_event.log_failed", { error, type });
  } catch (error) {
    logger.error("auth_event.log_failed", { error, type });
  }
}

/**
 * Registra un evento de sistema (intentos fallidos sin sesión, invitaciones,
 * bloqueos). Usa la service role: solo desde el servidor.
 */
export async function recordSystemAuthEvent(event: {
  type: AuthEventType;
  userId?: string | null;
  email?: string | null;
  success?: boolean;
  metadata?: Record<string, Json>;
}) {
  try {
    const meta = await getRequestMeta();
    const { error } = await createAdminClient().rpc("log_auth_event_system", {
      p_user_id: event.userId ?? null,
      p_email: event.email ?? null,
      p_event_type: event.type,
      p_success: event.success ?? true,
      p_ip: meta.ip,
      p_user_agent: meta.userAgent,
      p_metadata: event.metadata ?? {},
    });
    if (error) logger.error("auth_event.system_log_failed", { error, type: event.type });
  } catch (error) {
    logger.error("auth_event.system_log_failed", { error, type: event.type });
  }
}

export interface LockStatus {
  locked: boolean;
  retryAfterSeconds: number;
}

/**
 * ¿Está bloqueado temporalmente este correo por demasiados intentos fallidos?
 * "login" cuenta contraseñas incorrectas; "mfa" cuenta códigos MFA incorrectos.
 * Falla cerrado: si no se puede consultar, se trata como bloqueado.
 */
export async function getLockStatus(email: string, kind: "login" | "mfa"): Promise<LockStatus> {
  const { data, error } = await createAdminClient().rpc("login_lock_status", {
    p_email: email,
    p_fail_event: kind === "login" ? "sign_in_failed" : "mfa_failed",
    p_ok_event: kind === "login" ? "sign_in" : "mfa_verified",
  });
  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    logger.error("auth.lock_status_failed", { error, kind });
    return { locked: true, retryAfterSeconds: 60 };
  }
  return {
    locked: data.locked === true,
    retryAfterSeconds: typeof data.retry_after_seconds === "number" ? data.retry_after_seconds : 0,
  };
}

export function describeRetry(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutes === 1 ? "1 minuto" : `${minutes} minutos`;
}
