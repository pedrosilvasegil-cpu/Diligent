import { ForbiddenError } from "@/lib/errors";
import { setOrganizationModule } from "./actions";

const ORG = "30000000-0000-4000-8000-00000000000a";

const state = vi.hoisted(() => ({
  catalog: [] as unknown[],
  enabled: [] as { module_key: string }[],
  allow: false,
  upsert: vi.fn(),
  assertPlatformAdmin: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  assertPlatformAdmin: state.assertPlatformAdmin,
  assertPermission: vi.fn(),
  getOrgContext: vi.fn(),
}));
vi.mock("@/modules/members/service", () => ({ inviteUserToOrganization: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ data: state.allow, error: null }),
    from: (table: string) => ({
      select: () => {
        const rows = table === "modules" ? state.catalog : state.enabled;
        const result = Promise.resolve({ data: rows, error: null }) as Promise<unknown> & {
          eq: () => unknown;
        };
        result.eq = () => ({ eq: () => Promise.resolve({ data: rows, error: null }) });
        return result;
      },
      upsert: async (values: unknown) => {
        state.upsert(values);
        return { error: null };
      },
    }),
  }),
}));

const catalog = [
  { key: "core", name: "Núcleo", is_core: true, availability: "available", dependencies: [] },
  {
    key: "dd",
    name: "Debida diligencia",
    is_core: false,
    availability: "available",
    dependencies: ["core"],
  },
  {
    key: "q",
    name: "Cuestionarios",
    is_core: false,
    availability: "available",
    dependencies: ["dd"],
  },
  {
    key: "r",
    name: "Reportes",
    is_core: false,
    availability: "in_development",
    dependencies: ["dd"],
  },
];
const form = (moduleKey: string, enabled: boolean) => {
  const data = new FormData();
  data.set("organizationId", ORG);
  data.set("moduleKey", moduleKey);
  data.set("enabled", String(enabled));
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  state.catalog = catalog;
  state.enabled = [];
  state.allow = false;
  state.assertPlatformAdmin.mockResolvedValue({ id: "super" });
});

describe("activación de módulos por empresa (servidor)", () => {
  it("solo el superadministrador activa módulos", async () => {
    state.assertPlatformAdmin.mockRejectedValue(new ForbiddenError());
    const r = await setOrganizationModule(null, form("dd", true));
    expect(r?.ok).toBe(false);
    expect(state.upsert).not.toHaveBeenCalled();
  });

  it("activa un módulo disponible", async () => {
    const r = await setOrganizationModule(null, form("dd", true));
    expect(r?.ok).toBe(true);
    expect(state.upsert).toHaveBeenCalledWith({
      organization_id: ORG,
      module_key: "dd",
      enabled: true,
    });
  });

  it("rechaza módulos en desarrollo, salvo en entornos que lo permiten", async () => {
    state.enabled = [{ module_key: "dd" }];
    const denied = await setOrganizationModule(null, form("r", true));
    expect(denied?.ok).toBe(false);
    expect(denied && !denied.ok && denied.error).toMatch(/en desarrollo/);
    expect(state.upsert).not.toHaveBeenCalled();
    state.allow = true;
    expect((await setOrganizationModule(null, form("r", true)))?.ok).toBe(true);
  });

  it("exige las dependencias activas y protege al módulo del que otros dependen", async () => {
    const missing = await setOrganizationModule(null, form("q", true));
    expect(missing && !missing.ok && missing.error).toMatch(
      /Requiere activar antes: Debida diligencia/,
    );
    state.enabled = [{ module_key: "dd" }, { module_key: "q" }];
    const dependent = await setOrganizationModule(null, form("dd", false));
    expect(dependent && !dependent.ok && dependent.error).toMatch(/Cuestionarios/);
    const core = await setOrganizationModule(null, form("core", false));
    expect(core && !core.ok && core.error).toMatch(/núcleo/);
    expect(state.upsert).not.toHaveBeenCalled();
  });
});
