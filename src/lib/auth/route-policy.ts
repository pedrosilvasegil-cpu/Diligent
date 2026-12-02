import type { SessionVerdict } from "./session-policy";

/**
 * Decisión de acceso a rutas, pura y sin dependencias para poder probarla.
 * La ejecuta el middleware en cada petición (ver src/lib/supabase/middleware.ts).
 */

/** Rutas accesibles sin sesión. */
const PUBLIC_PATHS = ["/login", "/recuperar", "/auth", "/api/health", "/configuracion-pendiente"];
/** Rutas que establecen la sesión: se ejecutan antes de que exista la cookie propia. */
const SESSION_BOOTSTRAP_PATHS = ["/auth", "/api/health"];
/** Rutas permitidas con sesión aal1 aunque el usuario tenga MFA activado. */
const AAL_EXEMPT_PATHS = ["/mfa/verificar", "/auth", "/api/health", "/configuracion-pendiente"];

function matches(pathname: string, paths: readonly string[]): boolean {
  return paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function isPublicPath(pathname: string): boolean {
  // Defensa en profundidad: la URL ya llega normalizada, pero nunca se confía en
  // segmentos "." / ".." ni en barras invertidas para decidir que una ruta es pública.
  if (/(^|\/)\.{1,2}(\/|$)/.test(pathname) || pathname.includes("\\")) return false;
  return pathname === "/" || matches(pathname, PUBLIC_PATHS);
}

export interface RouteInput {
  pathname: string;
  authenticated: boolean;
  session: SessionVerdict["status"];
  /** El usuario tiene un factor MFA verificado. */
  hasMfa: boolean;
  /** Nivel de aseguramiento de la sesión actual. */
  aal: "aal1" | "aal2" | null;
}

export type RouteDecision =
  | { type: "next"; signOut?: boolean; refreshSession?: boolean }
  | { type: "redirect"; to: string; signOut?: boolean };

export function decideRoute(input: RouteInput): RouteDecision {
  const { pathname, authenticated, session, hasMfa, aal } = input;
  const isPublic = isPublicPath(pathname);

  if (!authenticated) {
    if (isPublic) return { type: "next" };
    return { type: "redirect", to: `/login?next=${encodeURIComponent(pathname)}` };
  }

  // Sesión de Supabase válida pero sin cookie de política vigente: caducada,
  // alterada o inexistente → se cierra y se exige iniciar sesión de nuevo.
  if (session !== "valid") {
    if (matches(pathname, SESSION_BOOTSTRAP_PATHS)) return { type: "next" };
    if (isPublic) return { type: "next", signOut: true };
    const error = session === "expired" ? "sesion-expirada" : "sesion-invalida";
    return { type: "redirect", to: `/login?error=${error}`, signOut: true };
  }

  // MFA activado pero el segundo factor aún no se verificó en esta sesión.
  if (hasMfa && aal !== "aal2" && !isPublic && !matches(pathname, AAL_EXEMPT_PATHS)) {
    return { type: "redirect", to: `/mfa/verificar?next=${encodeURIComponent(pathname)}` };
  }

  return { type: "next", refreshSession: true };
}
