import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { decideRoute, isPublicPath } from "@/lib/auth/route-policy";
import {
  createSessionToken,
  SESSION_COOKIE,
  sessionCookieOptions,
  shouldRefreshActivity,
  verifySessionToken,
  type SessionVerdict,
} from "@/lib/auth/session-policy";
import { getSessionPolicy, getSessionSecret, isPlatformConfigured } from "@/lib/env";
import type { Database } from "@/types/database";

export { isPublicPath };

/**
 * Registra la expiración de sesión en los eventos de autenticación. Usa la
 * service role con supabase-js directamente (el módulo admin es "server-only" y
 * no se puede importar en el middleware). Nunca bloquea la respuesta.
 */
async function recordSessionExpired(userId: string, reason: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await createSupabaseClient<Database>(url, key, { auth: { persistSession: false } }).rpc(
      "log_auth_event_system",
      {
        p_user_id: userId,
        p_email: null,
        p_event_type: "session_expired",
        p_success: true,
        p_metadata: { reason },
      },
    );
  } catch {
    // La auditoría de expiración es de mejor esfuerzo.
  }
}

/**
 * Se ejecuta en cada petición:
 *  1. refresca la sesión de Supabase (cookies);
 *  2. aplica la política de sesión (inactividad y duración máxima);
 *  3. exige el segundo factor si el usuario tiene MFA activado;
 *  4. redirige a /login las rutas privadas sin sesión.
 * La autorización fina se hace en el servidor (layouts y acciones) y en RLS.
 */
export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!isPlatformConfigured()) {
    if (pathname.startsWith("/api") || pathname === "/configuracion-pendiente") {
      return NextResponse.next({ request });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/configuracion-pendiente";
    url.search = "";
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // No insertar lógica entre createServerClient y getUser (recomendación de Supabase).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const now = Date.now();
  const policy = getSessionPolicy();
  const secret = getSessionSecret()!;

  let session: SessionVerdict = { status: "missing" };
  let hasMfa = false;
  let aal: "aal1" | "aal2" | null = null;

  if (user) {
    session = await verifySessionToken(
      request.cookies.get(SESSION_COOKIE)?.value,
      user.id,
      now,
      policy,
      secret,
    );
    hasMfa = (user.factors ?? []).some((factor) => factor.status === "verified");
    if (hasMfa) {
      const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      aal = data?.currentLevel === "aal2" ? "aal2" : "aal1";
    }
  }

  const decision = decideRoute({
    pathname,
    authenticated: Boolean(user),
    session: session.status,
    hasMfa,
    aal,
  });

  if (decision.signOut && user) {
    if (session.status === "expired") {
      await recordSessionExpired(user.id, session.reason);
    }
    await supabase.auth.signOut();
  }

  if (decision.type === "redirect") {
    const url = request.nextUrl.clone();
    const target = new URL(decision.to, request.nextUrl.origin);
    url.pathname = target.pathname;
    url.search = target.search;
    const redirectResponse = NextResponse.redirect(url);
    // Conserva las cookies que Supabase actualizó (por ejemplo, al cerrar sesión).
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
    if (decision.signOut) redirectResponse.cookies.delete(SESSION_COOKIE);
    return redirectResponse;
  }

  if (decision.signOut) {
    response.cookies.delete(SESSION_COOKIE);
  } else if (
    user &&
    decision.refreshSession &&
    session.status === "valid" &&
    shouldRefreshActivity(session.lastActivity, now)
  ) {
    response.cookies.set(
      SESSION_COOKIE,
      await createSessionToken(user.id, session.startedAt, now, secret),
      sessionCookieOptions(policy, process.env.NODE_ENV === "production"),
    );
  }

  return response;
}
