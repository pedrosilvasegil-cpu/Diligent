import { decideRoute, isPublicPath, type RouteInput } from "./route-policy";

const base: RouteInput = {
  pathname: "/admin",
  authenticated: true,
  session: "valid",
  hasMfa: false,
  aal: null,
};

describe("isPublicPath", () => {
  it.each([
    ["/", true],
    ["/login", true],
    ["/recuperar", true],
    ["/auth/callback", true],
    ["/api/health", true],
    ["/admin", false],
    ["/empresa/acme", false],
    ["/cuenta/seguridad", false],
    ["/mfa/verificar", false],
    ["/loginx", false],
    ["/login/../admin", false],
  ])("%s → %s", (path, expected) => {
    expect(isPublicPath(path)).toBe(expected);
  });
});

describe("decideRoute · sin sesión", () => {
  it.each([
    "/admin",
    "/admin/organizaciones",
    "/empresa/acme",
    "/portal",
    "/cuenta",
    "/inicio",
    "/mfa/verificar",
  ])("redirige %s a /login conservando el destino", (pathname) => {
    expect(decideRoute({ ...base, pathname, authenticated: false, session: "missing" })).toEqual({
      type: "redirect",
      to: `/login?next=${encodeURIComponent(pathname)}`,
    });
  });

  it.each(["/login", "/recuperar", "/auth/callback", "/api/health"])("permite %s", (pathname) => {
    expect(decideRoute({ ...base, pathname, authenticated: false, session: "missing" })).toEqual({
      type: "next",
    });
  });
});

describe("decideRoute · expiración de sesión", () => {
  it("cierra la sesión y redirige cuando expiró", () => {
    expect(decideRoute({ ...base, session: "expired" })).toEqual({
      type: "redirect",
      to: "/login?error=sesion-expirada",
      signOut: true,
    });
  });

  it.each(["missing", "invalid"] as const)("trata la cookie %s como sesión inválida", (session) => {
    expect(decideRoute({ ...base, session })).toEqual({
      type: "redirect",
      to: "/login?error=sesion-invalida",
      signOut: true,
    });
  });

  it("cierra la sesión vencida al visitar una ruta pública sin redirigir (evita bucles)", () => {
    expect(decideRoute({ ...base, pathname: "/login", session: "expired" })).toEqual({
      type: "next",
      signOut: true,
    });
  });

  it("deja pasar las rutas que establecen la sesión (callback de correo)", () => {
    expect(decideRoute({ ...base, pathname: "/auth/callback", session: "missing" })).toEqual({
      type: "next",
    });
  });
});

describe("decideRoute · MFA", () => {
  it("exige el segundo factor antes de cualquier ruta privada", () => {
    expect(decideRoute({ ...base, hasMfa: true, aal: "aal1" })).toEqual({
      type: "redirect",
      to: "/mfa/verificar?next=%2Fadmin",
    });
  });

  it("permite verificar el factor y salir con aal1", () => {
    expect(
      decideRoute({ ...base, pathname: "/mfa/verificar", hasMfa: true, aal: "aal1" }).type,
    ).toBe("next");
  });

  it("permite la ruta con aal2", () => {
    expect(decideRoute({ ...base, hasMfa: true, aal: "aal2" })).toEqual({
      type: "next",
      refreshSession: true,
    });
  });

  it("sin MFA activado no se pide el segundo factor", () => {
    expect(decideRoute({ ...base, hasMfa: false, aal: null })).toEqual({
      type: "next",
      refreshSession: true,
    });
  });
});
