/**
 * Política de sesión de la aplicación (inactividad y duración máxima).
 *
 * Una cookie httpOnly firmada con HMAC-SHA256 registra el inicio de la sesión y
 * su última actividad. Se firma para que el usuario no pueda alargar su propia
 * sesión editando la cookie, y se vincula al id de usuario para que no sirva
 * con otra cuenta. Solo usa Web Crypto: funciona en Edge (middleware) y Node.
 */
export const SESSION_COOKIE = "dd_session";

/** Margen tolerado entre relojes de servidores distintos. */
const CLOCK_SKEW_MS = 60_000;
/** La cookie solo se reescribe si pasó más de este tiempo desde la última actividad. */
export const ACTIVITY_REFRESH_MS = 60_000;

export interface SessionPolicy {
  idleMs: number;
  maxMs: number;
}

export type SessionVerdict =
  | { status: "valid"; startedAt: number; lastActivity: number }
  | { status: "missing" | "invalid" }
  | { status: "expired"; reason: "idle" | "absolute" };

const encoder = new TextEncoder();

async function importKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function toBase64Url(buffer: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export async function createSessionToken(
  userId: string,
  startedAt: number,
  lastActivity: number,
  secret: string,
): Promise<string> {
  const data = `${userId}.${startedAt}.${lastActivity}`;
  const signature = await crypto.subtle.sign("HMAC", await importKey(secret), encoder.encode(data));
  return `${data}.${toBase64Url(signature)}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
  userId: string,
  now: number,
  policy: SessionPolicy,
  secret: string,
): Promise<SessionVerdict> {
  if (!token) return { status: "missing" };

  const parts = token.split(".");
  if (parts.length !== 4) return { status: "invalid" };
  const [tokenUser, started, last, signature] = parts as [string, string, string, string];
  if (tokenUser !== userId) return { status: "invalid" };

  const signatureBytes = fromBase64Url(signature);
  if (!signatureBytes) return { status: "invalid" };
  // crypto.subtle.verify compara en tiempo constante.
  const authentic = await crypto.subtle.verify(
    "HMAC",
    await importKey(secret),
    signatureBytes,
    encoder.encode(`${tokenUser}.${started}.${last}`),
  );
  if (!authentic) return { status: "invalid" };

  const startedAt = Number(started);
  const lastActivity = Number(last);
  if (
    !Number.isFinite(startedAt) ||
    !Number.isFinite(lastActivity) ||
    lastActivity < startedAt ||
    startedAt > now + CLOCK_SKEW_MS ||
    lastActivity > now + CLOCK_SKEW_MS
  ) {
    return { status: "invalid" };
  }

  if (now - startedAt > policy.maxMs) return { status: "expired", reason: "absolute" };
  if (now - lastActivity > policy.idleMs) return { status: "expired", reason: "idle" };
  return { status: "valid", startedAt, lastActivity };
}

export function shouldRefreshActivity(lastActivity: number, now: number): boolean {
  return now - lastActivity > ACTIVITY_REFRESH_MS;
}

export function sessionCookieOptions(policy: SessionPolicy, secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.ceil(policy.maxMs / 1000),
  };
}
