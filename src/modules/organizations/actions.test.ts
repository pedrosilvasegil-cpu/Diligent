import { ForbiddenError } from "@/lib/errors";
import { setOrganizationModule, setOrganizationStatus, updateOrganizationByAdmin } from "./actions";

const mocks = vi.hoisted(() => ({
  assertPlatformAdmin: vi.fn(),
  update: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  assertPlatformAdmin: mocks.assertPlatformAdmin,
  assertPermission: vi.fn(),
  getOrgContext: vi.fn(),
}));
vi.mock("@/modules/members/service", () => ({ inviteUserToOrganization: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      update: (values: unknown) => {
        mocks.update(values);
        return { eq: () => ({ select: async () => ({ data: [{ id: "x" }], error: null }) }) };
      },
      upsert: async (values: unknown) => {
        mocks.upsert(values);
        return { error: null };
      },
    }),
  }),
}));

const ORG = "30000000-0000-4000-8000-00000000000a";
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

beforeEach(() => vi.clearAllMocks());

describe("acciones de superadministrador: autorización en el servidor", () => {
  it("rechaza a quien no es superadministrador y no escribe nada", async () => {
    mocks.assertPlatformAdmin.mockRejectedValue(new ForbiddenError());
    const results = await Promise.all([
      setOrganizationStatus(
        null,
        form({ organizationId: ORG, status: "suspended", reason: "Mora" }),
      ),
      updateOrganizationByAdmin(null, form({ organizationId: ORG, name: "Alfa", maxUsers: "5" })),
      setOrganizationModule(
        null,
        form({ organizationId: ORG, moduleKey: "third_party_dd", enabled: "true" }),
      ),
    ]);
    for (const r of results) expect(r?.ok).toBe(false);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("suspende registrando el motivo y reactivar lo limpia", async () => {
    mocks.assertPlatformAdmin.mockResolvedValue({ id: "u" });
    await setOrganizationStatus(
      null,
      form({ organizationId: ORG, status: "suspended", reason: "Mora en el pago" }),
    );
    expect(mocks.update).toHaveBeenLastCalledWith({
      status: "suspended",
      suspension_reason: "Mora en el pago",
    });
    await setOrganizationStatus(null, form({ organizationId: ORG, status: "active" }));
    expect(mocks.update).toHaveBeenLastCalledWith({ status: "active", suspension_reason: null });
  });

  it("no suspende sin motivo", async () => {
    mocks.assertPlatformAdmin.mockResolvedValue({ id: "u" });
    const r = await setOrganizationStatus(null, form({ organizationId: ORG, status: "suspended" }));
    expect(r?.ok).toBe(false);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("guarda los límites informados y trata vacío como sin límite", async () => {
    mocks.assertPlatformAdmin.mockResolvedValue({ id: "u" });
    const r = await updateOrganizationByAdmin(
      null,
      form({ organizationId: ORG, name: "Alfa Ficticia", maxUsers: "25", maxStorageMb: "" }),
    );
    expect(r?.ok).toBe(true);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ max_users: 25, max_storage_mb: null }),
    );
  });
});
