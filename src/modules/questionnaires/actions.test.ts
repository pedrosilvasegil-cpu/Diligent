import type { Permission } from "@/lib/auth/permissions";
import {
  createQuestionnaire,
  publishVersion,
  saveQuestion,
  addSection,
  deleteQuestion,
} from "./actions";

/**
 * Las acciones jamás confían en los identificadores del navegador: una versión o sección
 * de OTRA empresa responde «no existe» y no se escribe nada (RLS lo reconfirma en SQL).
 */
const ORG_A = "50000000-0000-4000-8000-00000000000a";
const VERSION_B = "70000000-0000-4000-8000-0000000000b1";
const SECTION = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  modules: ["questionnaires"] as string[],
  calls: [] as { table: string; op: string; filters: [string, unknown][]; payload?: unknown }[],
  found: null as unknown,
  rpcs: [] as { name: string; args: unknown }[],
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", async () => {
  const { PermissionSet } = await import("@/lib/auth/permissions");
  const { ForbiddenError } = await import("@/lib/errors");
  return {
    getOrgContext: async () => ({
      organization: { id: "50000000-0000-4000-8000-00000000000a", slug: "alfa" },
      permissions: new PermissionSet(state.permissions),
      enabledModules: state.modules,
      userId: "u1",
      roleKey: "admin",
    }),
    assertPermission: (ctx: { permissions: { has: (p: string) => boolean } }, p: Permission) => {
      if (!ctx.permissions.has(p)) throw new ForbiddenError();
    },
    assertModule: (ctx: { enabledModules: string[] }, key: string) => {
      if (!ctx.enabledModules.includes(key))
        throw new ForbiddenError("El módulo no está activo para esta empresa.");
    },
  };
});
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      state.rpcs.push({ name, args });
      return { data: null, error: null };
    },
    from: (table: string) => {
      const call = {
        table,
        op: "select",
        filters: [] as [string, unknown][],
        payload: undefined as unknown,
      };
      state.calls.push(call);
      const chain: Record<string, unknown> = {};
      for (const op of ["insert", "update", "delete"]) {
        chain[op] = (payload?: unknown) => {
          call.op = op;
          call.payload = payload;
          return chain;
        };
      }
      for (const f of ["select", "order", "limit"]) chain[f] = () => chain;
      chain.eq = (c: string, v: unknown) => {
        call.filters.push([c, v]);
        return chain;
      };
      chain.single = async () => ({ data: { id: "new" }, error: null });
      chain.maybeSingle = async () => ({ data: state.found, error: null });
      chain.then = (resolve: (v: unknown) => void) =>
        resolve({ data: state.found ? [state.found] : [], error: null, count: 0 });
      return chain;
    },
  }),
}));

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.append(k, v);
  return data;
};
const question = { sectionId: SECTION, type: "short_text", title: "Pregunta de prueba" };

beforeEach(() => {
  state.permissions = [
    "questionnaires.view",
    "questionnaires.create",
    "questionnaires.edit",
    "questionnaires.approve",
  ];
  state.modules = ["questionnaires"];
  state.calls = [];
  state.found = null;
  state.rpcs = [];
});

describe("permisos y módulo", () => {
  it("sin permiso de crear no se escribe nada", async () => {
    state.permissions = ["questionnaires.view"];
    expect(await createQuestionnaire("alfa", null, form({ name: "Proveedores" }))).toMatchObject({
      ok: false,
    });
    expect(state.calls).toHaveLength(0);
  });
  it("con el módulo desactivado fallan todas las acciones", async () => {
    state.modules = [];
    const r = await createQuestionnaire("alfa", null, form({ name: "Proveedores" }));
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("módulo") });
    expect(state.calls).toHaveLength(0);
  });
  it("crea en la empresa del espacio e ignora un organization_id enviado", async () => {
    await createQuestionnaire("alfa", null, form({ name: "Proveedores", organization_id: "otra" }));
    const insert = state.calls.find((c) => c.table === "questionnaires" && c.op === "insert");
    expect(insert?.payload).toMatchObject({ organization_id: ORG_A, name: "Proveedores" });
  });
  it("solo quien aprueba publica", async () => {
    state.permissions = ["questionnaires.view", "questionnaires.edit", "questionnaires.create"];
    expect(await publishVersion("alfa", VERSION_B)).toMatchObject({ ok: false });
    expect(state.calls).toHaveLength(0);
  });
});

describe("identificadores de otra empresa o de versiones cerradas", () => {
  it("no se edita una versión ajena", async () => {
    const r = await saveQuestion("alfa", VERSION_B, null, null, form(question));
    expect(r).toMatchObject({ ok: false, error: "La versión no existe." });
    expect(state.calls[0]?.filters).toContainEqual(["organization_id", ORG_A]);
    expect(state.calls.some((c) => c.op === "insert")).toBe(false);
  });
  it("no se edita una versión publicada", async () => {
    state.found = { id: VERSION_B, questionnaire_id: "q", status: "published", version_number: 1 };
    const r = await saveQuestion("alfa", VERSION_B, null, null, form(question));
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("no se puede editar") });
    expect(await addSection("alfa", VERSION_B, null, form({ title: "Nueva" }))).toMatchObject({
      ok: false,
    });
    expect(await deleteQuestion("alfa", VERSION_B, SECTION)).toMatchObject({ ok: false });
    expect(state.calls.some((c) => c.op === "insert" || c.op === "delete")).toBe(false);
  });
  it("una versión con identificador inválido se rechaza antes de consultar", async () => {
    expect(await publishVersion("alfa", "1 or 1=1")).toMatchObject({ ok: false });
    expect(state.calls).toHaveLength(0);
  });
  it("rechaza opciones mal formadas sin tocar la base", async () => {
    state.found = { id: VERSION_B, questionnaire_id: "q", status: "draft", version_number: 1 };
    const r = await saveQuestion(
      "alfa",
      VERSION_B,
      null,
      null,
      form({ ...question, type: "single_choice", optionsText: "Única" }),
    );
    expect(r).toMatchObject({ ok: false });
    expect(state.calls.some((c) => c.op === "insert")).toBe(false);
  });
});
