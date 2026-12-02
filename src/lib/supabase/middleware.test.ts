// @vitest-environment node
import { NextRequest } from "next/server";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth/session-policy";
import { updateSession } from "./middleware";

const mocks = vi.hoisted(() => ({
  user: null as null | { id: string; factors?: { status: string }[] },
  aal: "aal1",
  signOut: vi.fn(async () => ({ error: null })),
  rpc: vi.fn(async () => ({ error: null })),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: mocks.user } }),
      signOut: mocks.signOut,
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: mocks.aal } }) },
    },
  }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc: mocks.rpc }) }));

const SECRET = "s".repeat(40);
const USER_ID = "00000000-0000-0000-0000-00000000000a";
const MIN = 60_000;
const HOUR = 60 * MIN;

async function request(path: string, session?: { userId?: string; started: number; last: number }) {
  const headers: Record<string, string> = {};
  if (session) {
    const token = await createSessionToken(
      session.userId ?? USER_ID,
      session.started,
      session.last,
      SECRET,
    );
    headers.cookie = `${SESSION_COOKIE}=${token}`;
  }
  return new NextRequest(`http://localhost${path}`, { headers });
}

function location(response: Response) {
  const value = response.headers.get("location");
  if (!value) return null;
  const url = new URL(value);
  return url.pathname + url.search;
}

const isNext = (response: Response) => response.headers.get("x-middleware-next") === "1";
const clearsSessionCookie = (response: Response) =>
  response.headers
    .getSetCookie()
    .some((c) => c.startsWith(`${SESSION_COOKIE}=;`) || /dd_session=;/.test(c));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "a".repeat(40));
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SECRET);
  vi.stubEnv("SESSION_SECRET", "");
  vi.stubEnv("SESSION_IDLE_MINUTES", "30");
  vi.stubEnv("SESSION_MAX_HOURS", "12");
  mocks.user = null;
  mocks.aal = "aal1";
  mocks.signOut.mockClear();
  mocks.rpc.mockClear();
});

afterEach(() => vi.unstubAllEnvs());

describe("middleware · acceso no autorizado", () => {
  it.each(["/admin", "/empresa/acme", "/portal", "/cuenta/seguridad", "/inicio"])(
    "redirige %s a /login sin sesión",
    async (path) => {
      const response = await updateSession(await request(path));
      expect(response.status).toBe(307);
      expect(location(response)).toBe(`/login?next=${encodeURIComponent(path)}`);
    },
  );

  it("permite las rutas públicas sin sesión", async () => {
    for (const path of ["/login", "/recuperar", "/api/health"]) {
      expect(isNext(await updateSession(await request(path)))).toBe(true);
    }
  });

  it("muestra la pantalla de configuración pendiente si faltan variables", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const response = await updateSession(await request("/admin"));
    expect(location(response)).toBe("/configuracion-pendiente");
  });

  it("no deja pasar si falta el secreto de sesión", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const response = await updateSession(await request("/admin"));
    expect(location(response)).toBe("/configuracion-pendiente");
  });
});

describe("middleware · expiración y validez de la sesión", () => {
  beforeEach(() => {
    mocks.user = { id: USER_ID };
  });

  it("permite una sesión vigente", async () => {
    const now = Date.now();
    const response = await updateSession(
      await request("/admin", { started: now - 10 * MIN, last: now - 5_000 }),
    );
    expect(isNext(response)).toBe(true);
    expect(mocks.signOut).not.toHaveBeenCalled();
    // Actividad muy reciente: no se reescribe la cookie en cada petición.
    expect(response.headers.getSetCookie().some((c) => c.startsWith(SESSION_COOKIE))).toBe(false);
  });

  it("renueva la actividad cuando pasó el umbral", async () => {
    const now = Date.now();
    const response = await updateSession(
      await request("/admin", { started: now - 10 * MIN, last: now - 5 * MIN }),
    );
    expect(isNext(response)).toBe(true);
    const cookie = response.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
  });

  it("cierra la sesión tras 31 minutos de inactividad", async () => {
    const now = Date.now();
    const response = await updateSession(
      await request("/empresa/acme", { started: now - 2 * HOUR, last: now - 31 * MIN }),
    );
    expect(response.status).toBe(307);
    expect(location(response)).toBe("/login?error=sesion-expirada");
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(clearsSessionCookie(response)).toBe(true);
    // Se registra el evento de expiración.
    expect(mocks.rpc).toHaveBeenCalledWith(
      "log_auth_event_system",
      expect.objectContaining({
        p_user_id: USER_ID,
        p_event_type: "session_expired",
        p_metadata: { reason: "idle" },
      }),
    );
  });

  it("cierra la sesión al superar la duración máxima aunque haya actividad", async () => {
    const now = Date.now();
    const response = await updateSession(
      await request("/admin", { started: now - 13 * HOUR, last: now - MIN }),
    );
    expect(location(response)).toBe("/login?error=sesion-expirada");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "log_auth_event_system",
      expect.objectContaining({ p_metadata: { reason: "absolute" } }),
    );
  });

  it("respeta una política de inactividad configurada", async () => {
    vi.stubEnv("SESSION_IDLE_MINUTES", "5");
    const now = Date.now();
    const response = await updateSession(
      await request("/admin", { started: now - HOUR, last: now - 6 * MIN }),
    );
    expect(location(response)).toBe("/login?error=sesion-expirada");
  });

  it("rechaza una sesión de Supabase sin cookie de política (robo de cookies de Supabase)", async () => {
    const response = await updateSession(await request("/admin"));
    expect(location(response)).toBe("/login?error=sesion-invalida");
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it("rechaza la cookie de política de otro usuario", async () => {
    const now = Date.now();
    const response = await updateSession(
      await request("/admin", {
        userId: "00000000-0000-0000-0000-00000000000b",
        started: now - MIN,
        last: now - MIN,
      }),
    );
    expect(location(response)).toBe("/login?error=sesion-invalida");
  });

  it("no entra en bucle al visitar /login con una sesión vencida", async () => {
    const now = Date.now();
    const response = await updateSession(
      await request("/login", { started: now - 2 * HOUR, last: now - 40 * MIN }),
    );
    expect(isNext(response)).toBe(true);
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(clearsSessionCookie(response)).toBe(true);
  });

  it("permite que /auth/callback establezca la sesión aunque aún no exista la cookie", async () => {
    const response = await updateSession(await request("/auth/callback"));
    expect(isNext(response)).toBe(true);
    expect(mocks.signOut).not.toHaveBeenCalled();
  });
});

describe("middleware · autenticación multifactor", () => {
  beforeEach(() => {
    mocks.user = { id: USER_ID, factors: [{ status: "verified" }] };
  });

  it("exige el segundo factor si la sesión es aal1", async () => {
    const now = Date.now();
    const response = await updateSession(
      await request("/admin", { started: now - MIN, last: now - MIN }),
    );
    expect(location(response)).toBe("/mfa/verificar?next=%2Fadmin");
  });

  it("permite la pantalla de verificación con aal1", async () => {
    const now = Date.now();
    const response = await updateSession(
      await request("/mfa/verificar", { started: now - MIN, last: now - MIN }),
    );
    expect(isNext(response)).toBe(true);
  });

  it("permite el acceso con aal2", async () => {
    mocks.aal = "aal2";
    const now = Date.now();
    const response = await updateSession(
      await request("/admin", { started: now - MIN, last: now - MIN }),
    );
    expect(isNext(response)).toBe(true);
  });

  it("un factor sin verificar no cuenta como MFA activado", async () => {
    mocks.user = { id: USER_ID, factors: [{ status: "unverified" }] };
    const now = Date.now();
    const response = await updateSession(
      await request("/admin", { started: now - MIN, last: now - MIN }),
    );
    expect(isNext(response)).toBe(true);
  });
});
