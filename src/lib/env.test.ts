import { ConfigurationError, getSessionPolicy, getSessionSecret, parsePublicEnv } from "./env";

describe("parsePublicEnv", () => {
  it("acepta una configuración válida y aplica valores por defecto", () => {
    const env = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "x".repeat(40),
    });
    expect(env.NEXT_PUBLIC_SITE_URL).toBe("http://localhost:3000");
  });

  it("lanza ConfigurationError con detalle cuando faltan variables", () => {
    expect(() => parsePublicEnv({})).toThrow(ConfigurationError);
    expect(() => parsePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: "no-es-url" })).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/,
    );
  });
});

describe("política de sesión", () => {
  it("usa 30 minutos de inactividad y 12 horas de duración por defecto", () => {
    expect(getSessionPolicy({})).toEqual({ idleMs: 30 * 60_000, maxMs: 12 * 3_600_000 });
  });

  it("acepta valores configurados dentro de los límites", () => {
    expect(getSessionPolicy({ SESSION_IDLE_MINUTES: "15", SESSION_MAX_HOURS: "8" })).toEqual({
      idleMs: 15 * 60_000,
      maxMs: 8 * 3_600_000,
    });
  });

  it("acota valores extremos y descarta los no numéricos", () => {
    expect(getSessionPolicy({ SESSION_IDLE_MINUTES: "0", SESSION_MAX_HOURS: "100000" })).toEqual({
      idleMs: 5 * 60_000,
      maxMs: 168 * 3_600_000,
    });
    expect(getSessionPolicy({ SESSION_IDLE_MINUTES: "abc" }).idleMs).toBe(30 * 60_000);
  });
});

describe("secreto de sesión", () => {
  const long = "x".repeat(32);
  it("prefiere SESSION_SECRET y usa la service role como respaldo", () => {
    expect(
      getSessionSecret({ SESSION_SECRET: long, SUPABASE_SERVICE_ROLE_KEY: "y".repeat(32) }),
    ).toBe(long);
    expect(getSessionSecret({ SUPABASE_SERVICE_ROLE_KEY: long })).toBe(long);
  });
  it("rechaza secretos ausentes o demasiado cortos", () => {
    expect(getSessionSecret({})).toBeNull();
    expect(getSessionSecret({ SESSION_SECRET: "corto" })).toBeNull();
  });
});
