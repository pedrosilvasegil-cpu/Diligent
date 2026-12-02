// @vitest-environment node
import {
  ACTIVITY_REFRESH_MS,
  createSessionToken,
  sessionCookieOptions,
  shouldRefreshActivity,
  verifySessionToken,
  type SessionPolicy,
} from "./session-policy";

const SECRET = "secreto-de-prueba-con-mas-de-20-caracteres";
const USER = "00000000-0000-0000-0000-00000000000a";
const OTHER = "00000000-0000-0000-0000-00000000000b";
const MIN = 60_000;
const HOUR = 60 * MIN;
const policy: SessionPolicy = { idleMs: 30 * MIN, maxMs: 12 * HOUR };
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);

describe("política de sesión", () => {
  it("acepta una sesión reciente", async () => {
    const token = await createSessionToken(USER, NOW - 5 * MIN, NOW - MIN, SECRET);
    expect(await verifySessionToken(token, USER, NOW, policy, SECRET)).toEqual({
      status: "valid",
      startedAt: NOW - 5 * MIN,
      lastActivity: NOW - MIN,
    });
  });

  it("expira por inactividad", async () => {
    const token = await createSessionToken(USER, NOW - 2 * HOUR, NOW - 31 * MIN, SECRET);
    expect(await verifySessionToken(token, USER, NOW, policy, SECRET)).toEqual({
      status: "expired",
      reason: "idle",
    });
  });

  it("no expira justo en el límite de inactividad", async () => {
    const token = await createSessionToken(USER, NOW - HOUR, NOW - 30 * MIN, SECRET);
    expect((await verifySessionToken(token, USER, NOW, policy, SECRET)).status).toBe("valid");
  });

  it("expira por duración máxima aunque haya actividad reciente", async () => {
    const token = await createSessionToken(USER, NOW - 13 * HOUR, NOW - MIN, SECRET);
    expect(await verifySessionToken(token, USER, NOW, policy, SECRET)).toEqual({
      status: "expired",
      reason: "absolute",
    });
  });

  it("reporta cookie ausente", async () => {
    expect(await verifySessionToken(undefined, USER, NOW, policy, SECRET)).toEqual({
      status: "missing",
    });
    expect(await verifySessionToken("", USER, NOW, policy, SECRET)).toEqual({ status: "missing" });
  });

  it("rechaza una cookie de otro usuario", async () => {
    const token = await createSessionToken(OTHER, NOW - MIN, NOW - MIN, SECRET);
    expect(await verifySessionToken(token, USER, NOW, policy, SECRET)).toEqual({
      status: "invalid",
    });
  });

  it("rechaza una cookie alterada para extender la sesión", async () => {
    const token = await createSessionToken(USER, NOW - 13 * HOUR, NOW - 31 * MIN, SECRET);
    const [uid, , , signature] = token.split(".");
    // El usuario intenta reescribir las fechas conservando la firma original.
    const forged = `${uid}.${NOW - MIN}.${NOW - MIN}.${signature}`;
    expect(await verifySessionToken(forged, USER, NOW, policy, SECRET)).toEqual({
      status: "invalid",
    });
  });

  it("rechaza una cookie firmada con otro secreto", async () => {
    const token = await createSessionToken(
      USER,
      NOW - MIN,
      NOW - MIN,
      "otro-secreto-distinto-de-20-caracteres",
    );
    expect(await verifySessionToken(token, USER, NOW, policy, SECRET)).toEqual({
      status: "invalid",
    });
  });

  it.each(["basura", "a.b.c", "a.b.c.d.e", `${USER}.1.2.%%%`, `${USER}.x.y.AAAA`])(
    "rechaza formato inválido: %s",
    async (token) => {
      expect((await verifySessionToken(token, USER, NOW, policy, SECRET)).status).toBe("invalid");
    },
  );

  it("rechaza fechas incoherentes o del futuro", async () => {
    const future = await createSessionToken(USER, NOW + 10 * MIN, NOW + 10 * MIN, SECRET);
    expect((await verifySessionToken(future, USER, NOW, policy, SECRET)).status).toBe("invalid");
    const reversed = await createSessionToken(USER, NOW - MIN, NOW - 5 * MIN, SECRET);
    expect((await verifySessionToken(reversed, USER, NOW, policy, SECRET)).status).toBe("invalid");
  });

  it("tolera una pequeña diferencia de relojes", async () => {
    const token = await createSessionToken(USER, NOW + 10_000, NOW + 10_000, SECRET);
    expect((await verifySessionToken(token, USER, NOW, policy, SECRET)).status).toBe("valid");
  });

  it("solo refresca la actividad pasado el umbral", () => {
    expect(shouldRefreshActivity(NOW - ACTIVITY_REFRESH_MS, NOW)).toBe(false);
    expect(shouldRefreshActivity(NOW - ACTIVITY_REFRESH_MS - 1, NOW)).toBe(true);
  });

  it("la cookie es httpOnly, SameSite=Lax y dura la sesión máxima", () => {
    expect(sessionCookieOptions(policy, true)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 12 * 3600,
    });
  });
});
