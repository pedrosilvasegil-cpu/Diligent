import "server-only";
import { cookies } from "next/headers";
import { ConfigurationError, getSessionPolicy, getSessionSecret } from "@/lib/env";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "./session-policy";

/** Inicia la política de sesión (inactividad y duración máxima) para el usuario. */
export async function startSession(userId: string) {
  const secret = getSessionSecret();
  if (!secret) throw new ConfigurationError("Falta SESSION_SECRET o SUPABASE_SERVICE_ROLE_KEY.");
  const now = Date.now();
  const store = await cookies();
  store.set(
    SESSION_COOKIE,
    await createSessionToken(userId, now, now, secret),
    sessionCookieOptions(getSessionPolicy(), process.env.NODE_ENV === "production"),
  );
}

export async function clearSession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
