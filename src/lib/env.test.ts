import { ConfigurationError, parsePublicEnv } from "./env";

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
