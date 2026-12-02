import { signIn, verifyMfaChallenge } from "./actions";

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
  rpc: vi.fn(async () => ({ data: null, error: null })),
  listFactors: vi.fn(),
  challengeAndVerify: vi.fn(),
  getLockStatus: vi.fn(),
  recordAuthEvent: vi.fn(),
  recordSystemAuthEvent: vi.fn(),
  startSession: vi.fn(),
  fetchAccessState: vi.fn(),
  requireUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), {
      digest: `NEXT_REDIRECT;replace;${url};307;`,
    });
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      signOut: mocks.signOut,
      mfa: { listFactors: mocks.listFactors, challengeAndVerify: mocks.challengeAndVerify },
    },
    rpc: mocks.rpc,
  }),
}));
vi.mock("@/lib/auth/events", () => ({
  getLockStatus: mocks.getLockStatus,
  recordAuthEvent: mocks.recordAuthEvent,
  recordSystemAuthEvent: mocks.recordSystemAuthEvent,
  describeRetry: (s: number) => `${Math.ceil(s / 60)} minutos`,
}));
vi.mock("@/lib/auth/session-cookie", () => ({
  startSession: mocks.startSession,
  clearSession: vi.fn(),
}));
vi.mock("@/lib/auth/access", () => ({ fetchAccessState: mocks.fetchAccessState }));
vi.mock("@/lib/auth/user", () => ({ requireUser: mocks.requireUser }));

const ACTIVE = {
  status: "active",
  hasMfa: false,
  aal: "aal1",
  isPlatformAdmin: false,
  mfaRequired: false,
};

function form(values: Record<string, string>) {
  const data = new FormData();
  Object.entries(values).forEach(([k, v]) => data.set(k, v));
  return data;
}

/** Ejecuta la acción y devuelve la ruta de la redirección (o el resultado si no hubo). */
async function run<T>(promise: Promise<T>): Promise<T | { redirectedTo: string }> {
  try {
    return await promise;
  } catch (error) {
    const digest = (error as { digest?: string }).digest;
    if (digest?.startsWith("NEXT_REDIRECT"))
      return { redirectedTo: digest.split(";")[2] as string };
    throw error;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getLockStatus.mockResolvedValue({ locked: false, retryAfterSeconds: 0 });
  mocks.signInWithPassword.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  mocks.fetchAccessState.mockResolvedValue(ACTIVE);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const credentials = { email: "Ana@Acme.com", password: "Segura12345", next: "" };

describe("signIn", () => {
  it("inicia sesión, registra el evento y arranca la política de sesión", async () => {
    const result = await run(signIn(null, form(credentials)));
    expect(result).toEqual({ redirectedTo: "/inicio" });
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: "ana@acme.com",
      password: "Segura12345",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("accept_pending_invitations");
    expect(mocks.recordAuthEvent).toHaveBeenCalledWith(
      expect.anything(),
      "sign_in",
      expect.anything(),
    );
    expect(mocks.startSession).toHaveBeenCalledWith("u1");
  });

  it("rechaza sin consultar a Supabase cuando la cuenta está bloqueada por intentos", async () => {
    mocks.getLockStatus.mockResolvedValue({ locked: true, retryAfterSeconds: 600 });
    const result = await signIn(null, form(credentials));
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("Demasiados intentos"),
    });
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it("registra el intento fallido y devuelve un mensaje genérico", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { message: "Invalid login credentials" },
    });
    const result = await signIn(null, form(credentials));
    expect(result).toEqual({ ok: false, error: "Correo o contraseña incorrectos." });
    expect(mocks.recordSystemAuthEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "sign_in_failed", email: "ana@acme.com", success: false }),
    );
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it("registra el bloqueo cuando el intento fallido alcanza el límite", async () => {
    mocks.signInWithPassword.mockResolvedValue({ data: { user: null }, error: { message: "x" } });
    mocks.getLockStatus
      .mockResolvedValueOnce({ locked: false, retryAfterSeconds: 0 })
      .mockResolvedValueOnce({ locked: true, retryAfterSeconds: 900 });
    await signIn(null, form(credentials));
    expect(mocks.recordSystemAuthEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "lockout" }),
    );
  });

  it.each(["blocked", "inactive"])(
    "rechaza y cierra la sesión de una cuenta %s",
    async (status) => {
      mocks.fetchAccessState.mockResolvedValue({ ...ACTIVE, status });
      const result = await signIn(null, form(credentials));
      expect(result).toMatchObject({
        ok: false,
        error: expect.stringContaining("no está habilitada"),
      });
      expect(mocks.signOut).toHaveBeenCalled();
      expect(mocks.startSession).not.toHaveBeenCalled();
      expect(mocks.recordSystemAuthEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "sign_in_failed",
          metadata: { reason: `account_${status}` },
        }),
      );
    },
  );

  it("deriva al segundo factor cuando el usuario tiene MFA", async () => {
    mocks.fetchAccessState.mockResolvedValue({ ...ACTIVE, hasMfa: true });
    const result = await run(signIn(null, form({ ...credentials, next: "/empresa/acme" })));
    expect(result).toEqual({ redirectedTo: "/mfa/verificar?next=%2Fempresa%2Facme" });
  });

  it("obliga a activar MFA cuando el rol o la organización lo exigen", async () => {
    mocks.fetchAccessState.mockResolvedValue({ ...ACTIVE, mfaRequired: true });
    const result = await run(signIn(null, form(credentials)));
    expect(result).toEqual({ redirectedTo: "/cuenta/seguridad?mfa=obligatorio" });
  });

  it("ignora destinos externos (redirección abierta)", async () => {
    const result = await run(signIn(null, form({ ...credentials, next: "https://malicioso.com" })));
    expect(result).toEqual({ redirectedTo: "/inicio" });
  });

  it("valida el formato antes de contactar a Supabase", async () => {
    const result = await signIn(null, form({ email: "no-es-correo", password: "x" }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { email: expect.any(Array) } });
    expect(mocks.getLockStatus).not.toHaveBeenCalled();
  });
});

describe("verifyMfaChallenge", () => {
  beforeEach(() => {
    mocks.requireUser.mockResolvedValue({ id: "u1", email: "ana@acme.com" });
    mocks.listFactors.mockResolvedValue({ data: { totp: [{ id: "f1" }] } });
    mocks.challengeAndVerify.mockResolvedValue({ error: null });
  });

  it("verifica el código y continúa al destino", async () => {
    const result = await run(verifyMfaChallenge(null, form({ code: "123 456", next: "/admin" })));
    expect(result).toEqual({ redirectedTo: "/admin" });
    expect(mocks.challengeAndVerify).toHaveBeenCalledWith({ factorId: "f1", code: "123456" });
    expect(mocks.recordAuthEvent).toHaveBeenCalledWith(expect.anything(), "mfa_verified");
  });

  it("registra el código incorrecto y no avanza", async () => {
    mocks.challengeAndVerify.mockResolvedValue({ error: { message: "Invalid TOTP code" } });
    const result = await verifyMfaChallenge(null, form({ code: "000000" }));
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("Código incorrecto"),
    });
    expect(mocks.recordAuthEvent).toHaveBeenCalledWith(expect.anything(), "mfa_failed", {
      success: false,
    });
  });

  it("bloquea temporalmente tras demasiados códigos incorrectos", async () => {
    mocks.getLockStatus.mockResolvedValue({ locked: true, retryAfterSeconds: 300 });
    const result = await verifyMfaChallenge(null, form({ code: "123456" }));
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("Demasiados códigos"),
    });
    expect(mocks.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("rechaza códigos con formato inválido sin llamar a Supabase", async () => {
    const result = await verifyMfaChallenge(null, form({ code: "12ab" }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { code: expect.any(Array) } });
    expect(mocks.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("falla si el usuario no tiene un factor configurado", async () => {
    mocks.listFactors.mockResolvedValue({ data: { totp: [] } });
    const result = await verifyMfaChallenge(null, form({ code: "123456" }));
    expect(result).toMatchObject({ ok: false });
  });
});
