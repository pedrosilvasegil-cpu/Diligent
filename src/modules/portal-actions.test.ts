import { ForbiddenError } from "@/lib/errors";
import { PermissionSet, type Permission } from "@/lib/auth/permissions";
import { setMemberBusinessUnits } from "./members/actions";
import { createRole, deleteRole, updateRole } from "./roles/actions";
import { createBusinessUnit, deleteStructureItem, updateBusinessUnit } from "./structure/actions";

/**
 * Pruebas de las acciones del servidor con identificadores manipulados: aunque el
 * navegador envíe el ID de un registro de OTRA empresa, toda consulta queda acotada
 * a la empresa del espacio de trabajo (y la base de datos lo reconfirma con RLS;
 * ver supabase/tests/enterprise_portal.test.sql).
 */
const ORG_A = "50000000-0000-4000-8000-00000000000a";
const ORG_B_RECORD = "70000000-0000-4000-8000-0000000000b1";
const OTHER_MEMBERSHIP = "80000000-0000-4000-8000-0000000000b1";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  calls: [] as { table: string; op: string; filters: [string, unknown][] }[],
  result: { data: [{ id: "x" }] as unknown, error: null as unknown },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", async () => {
  const { PermissionSet } = await import("@/lib/auth/permissions");
  const { ForbiddenError } = await import("@/lib/errors");
  return {
    getOrgContext: async () => ({
      organization: { id: "50000000-0000-4000-8000-00000000000a", slug: "alfa" },
      permissions: new PermissionSet(state.permissions),
      enabledModules: [],
      userId: "u1",
      roleKey: "admin",
    }),
    assertPermission: (ctx: { permissions: PermissionSet }, permission: Permission) => {
      if (!ctx.permissions.has(permission)) throw new ForbiddenError();
    },
  };
});
vi.mock("@/modules/members/service", () => ({ inviteUserToOrganization: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const call = { table, op: "select", filters: [] as [string, unknown][] };
      state.calls.push(call);
      const chain: Record<string, unknown> = {};
      const self = () => chain;
      for (const op of ["insert", "update", "delete"]) {
        chain[op] = () => {
          call.op = op;
          return chain;
        };
      }
      chain.select = self;
      chain.maybeSingle = async () => ({
        data: Array.isArray(state.result.data) ? (state.result.data[0] ?? null) : state.result.data,
        error: state.result.error,
      });
      for (const f of ["eq", "in"]) {
        chain[f] = (column: string, value: unknown) => {
          call.filters.push([column, value]);
          return chain;
        };
      }
      chain.then = (resolve: (v: unknown) => void) =>
        resolve({ data: state.result.data, error: state.result.error, count: 0 });
      return chain;
    },
  }),
}));

const form = (values: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    for (const v of Array.isArray(value) ? value : [value]) data.append(key, v);
  }
  return data;
};
const orgFilter = (table: string) =>
  state.calls
    .filter((c) => c.table === table)
    .map((c) => c.filters.find(([k]) => k === "organization_id")?.[1]);

beforeEach(() => {
  state.permissions = [];
  state.calls = [];
  state.result = { data: [{ id: "x" }], error: null };
});

describe("estructura organizacional", () => {
  it("sin permiso no toca la base de datos", async () => {
    state.permissions = ["org_structure.view"];
    const r = await createBusinessUnit("alfa", null, form({ name: "Retail" }));
    expect(r?.ok).toBe(false);
    expect(state.calls).toHaveLength(0);
  });

  it("editar con el ID de otra empresa se acota a la empresa actual", async () => {
    state.permissions = ["org_structure.edit"];
    await updateBusinessUnit("alfa", null, form({ id: ORG_B_RECORD, name: "Hackeada" }));
    expect(orgFilter("business_units")).toEqual([ORG_A]);
  });

  it("eliminar exige org_structure.delete y se acota a la empresa", async () => {
    state.permissions = ["org_structure.edit"];
    const denied = await deleteStructureItem(
      "alfa",
      null,
      form({ entity: "area", id: ORG_B_RECORD }),
    );
    expect(denied?.ok).toBe(false);
    state.permissions = ["org_structure.delete"];
    await deleteStructureItem("alfa", null, form({ entity: "area", id: ORG_B_RECORD }));
    expect(orgFilter("areas")).toEqual([ORG_A]);
  });

  it("rechaza identificadores que no son UUID", async () => {
    state.permissions = ["org_structure.edit"];
    const r = await updateBusinessUnit("alfa", null, form({ id: "1 OR 1=1", name: "X1" }));
    expect(r?.ok).toBe(false);
    expect(state.calls).toHaveLength(0);
  });
});

describe("roles personalizados", () => {
  it("no acepta permisos de plataforma ni inexistentes", async () => {
    state.permissions = ["roles.create", "third_parties.view"];
    for (const bad of ["platform.admin", "inventado.permiso"]) {
      const r = await createRole("alfa", null, form({ name: "Rol X", permissions: [bad] }));
      expect(r?.ok).toBe(false);
    }
    expect(state.calls).toHaveLength(0);
  });

  it("no otorga permisos que quien crea no posee (anti-escalada)", async () => {
    state.permissions = ["roles.create", "third_parties.view"];
    const r = await createRole(
      "alfa",
      null,
      form({ name: "Rol X", permissions: ["third_parties.view", "third_parties.approve"] }),
    );
    expect(r?.ok).toBe(false);
    expect(r && !r.ok && r.error).toMatch(/no lo posee|No puede otorgar/);
    expect(state.calls).toHaveLength(0);
  });

  it("crea el rol con clave generada y sin is_system", async () => {
    state.permissions = ["roles.create", "third_parties.view"];
    const r = await createRole(
      "alfa",
      null,
      form({ name: "Rol X", permissions: ["third_parties.view"] }),
    );
    expect(r?.ok).toBe(true);
    expect(state.calls[0]).toMatchObject({ table: "roles", op: "insert" });
  });

  it("editar y eliminar quedan acotados a la empresa y excluyen roles de sistema", async () => {
    state.permissions = ["roles.edit", "roles.delete", "third_parties.view"];
    await updateRole(
      "alfa",
      null,
      form({ roleId: ORG_B_RECORD, name: "Rol", permissions: ["third_parties.view"] }),
    );
    await deleteRole("alfa", null, form({ roleId: ORG_B_RECORD }));
    const writes = state.calls.filter((c) => c.op === "update" || c.op === "delete");
    expect(writes).toHaveLength(2);
    for (const w of writes) {
      expect(w.filters).toContainEqual(["organization_id", ORG_A]);
      expect(w.filters).toContainEqual(["is_system", false]);
    }
  });
});

describe("usuarios y unidades de negocio", () => {
  it("requiere members.edit", async () => {
    state.permissions = ["members.view"];
    const r = await setMemberBusinessUnits(
      "alfa",
      null,
      form({ membershipId: OTHER_MEMBERSHIP, businessUnitIds: [ORG_B_RECORD] }),
    );
    expect(r?.ok).toBe(false);
    expect(state.calls).toHaveLength(0);
  });

  it("una membresía de otra empresa no existe para la empresa actual", async () => {
    state.permissions = ["members.edit"];
    state.result = { data: [], error: null };
    const r = await setMemberBusinessUnits(
      "alfa",
      null,
      form({ membershipId: OTHER_MEMBERSHIP, businessUnitIds: [ORG_B_RECORD] }),
    );
    expect(r?.ok).toBe(false);
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]?.filters).toContainEqual(["organization_id", ORG_A]);
    expect(state.calls.some((c) => c.table === "membership_business_units")).toBe(false);
  });

  it("ForbiddenError se traduce a un mensaje seguro", () => {
    expect(new ForbiddenError().message).toMatch(/permisos/);
    expect(new PermissionSet([]).toArray()).toEqual([]);
  });
});
