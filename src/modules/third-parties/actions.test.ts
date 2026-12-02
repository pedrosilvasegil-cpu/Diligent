import ExcelJS from "exceljs";
import type { Permission } from "@/lib/auth/permissions";
import {
  addEvaluation,
  addRelatedPerson,
  createThirdParty,
  importThirdParties,
  updateThirdParty,
} from "./actions";

/**
 * Las acciones nunca confían en identificadores del navegador: aunque llegue el ID de un
 * tercero de OTRA empresa, toda consulta queda acotada a la empresa del espacio (y RLS lo
 * reconfirma: supabase/tests/third_parties.test.sql).
 */
const ORG_A = "50000000-0000-4000-8000-00000000000a";
const TYPE = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const FOREIGN_TP = "70000000-0000-4000-8000-0000000000b1";

const state = vi.hoisted(() => ({
  permissions: [] as string[],
  modules: ["third_party_dd"] as string[],
  calls: [] as { table: string; op: string; filters: [string, unknown][]; payload?: unknown }[],
  found: null as unknown,
  duplicates: [] as unknown[],
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAuditEvent: vi.fn() }));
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
vi.mock("./queries", () => ({
  getThirdPartyLookups: async () => ({
    types: [{ id: "7c9e6679-7425-40de-944b-e07fc1f90ae7", name: "Proveedor", isActive: true }],
    units: [],
    areas: [],
    members: [],
  }),
  listExistingForDuplicates: async () => [
    { taxId: "20123456789", country: "PE", name: "Servicios Andinos" },
  ],
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ data: state.duplicates, error: null }),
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
      chain.select = () => chain;
      chain.single = async () => ({ data: { id: "new" }, error: null });
      chain.maybeSingle = async () => ({ data: state.found, error: null });
      chain.eq = (c: string, v: unknown) => {
        call.filters.push([c, v]);
        return chain;
      };
      chain.then = (resolve: (v: unknown) => void) =>
        resolve({ data: state.found ? [state.found] : [], error: null });
      return chain;
    },
  }),
}));

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.append(k, v);
  return data;
};
const base = { personType: "legal", typeId: TYPE, name: "Servicios Nuevos SAC" };

beforeEach(() => {
  state.permissions = ["third_parties.create", "third_parties.edit", "third_parties.evaluate"];
  state.modules = ["third_party_dd"];
  state.calls = [];
  state.found = null;
  state.duplicates = [];
});

describe("permisos y módulo", () => {
  it("sin permiso de crear no se registra nada", async () => {
    state.permissions = ["third_parties.view"];
    const r = await createThirdParty("alfa", null, form(base));
    expect(r).toMatchObject({ ok: false });
    expect(state.calls).toHaveLength(0);
  });
  it("con el módulo desactivado las acciones fallan aunque haya permiso", async () => {
    state.modules = [];
    const r = await createThirdParty("alfa", null, form(base));
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("módulo") });
    expect(state.calls).toHaveLength(0);
  });
  it("crea el tercero en la empresa del espacio, ignorando un organization_id enviado", async () => {
    await createThirdParty("alfa", null, form({ ...base, organization_id: "otra" }));
    const insert = state.calls.find((c) => c.op === "insert");
    expect(insert?.payload).toMatchObject({ organization_id: ORG_A, name: "Servicios Nuevos SAC" });
  });
});

describe("duplicados por empresa", () => {
  it("bloquea el documento duplicado", async () => {
    state.duplicates = [{ id: "d1", name: "Servicios Andinos", match_kind: "tax_id" }];
    const r = await createThirdParty(
      "alfa",
      null,
      form({ ...base, country: "PE", taxIdType: "RUC", taxId: "20123456789" }),
    );
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("Ya existe") });
    expect(state.calls.some((c) => c.op === "insert")).toBe(false);
  });
  it("pide confirmación ante nombres parecidos y la acepta", async () => {
    state.duplicates = [{ id: "d1", name: "Servicios Nuevos", match_kind: "name" }];
    const first = await createThirdParty("alfa", null, form(base));
    expect(first).toMatchObject({
      ok: false,
      error: expect.stringContaining("Posibles duplicados"),
    });
    await createThirdParty("alfa", null, form({ ...base, confirmSimilar: "on" }));
    expect(state.calls.some((c) => c.op === "insert")).toBe(true);
  });
});

describe("identificadores de otra empresa", () => {
  it("no se edita un tercero ajeno", async () => {
    const r = await updateThirdParty("alfa", FOREIGN_TP, null, form(base));
    expect(r).toMatchObject({ ok: false, error: "El tercero no existe." });
    const lookup = state.calls[0];
    expect(lookup?.filters).toContainEqual(["organization_id", ORG_A]);
    expect(state.calls.some((c) => c.op === "update")).toBe(false);
  });
  it("no se vinculan personas ni evaluaciones a un tercero ajeno", async () => {
    const person = await addRelatedPerson(
      "alfa",
      FOREIGN_TP,
      null,
      form({ role: "legal_representative", fullName: "Intruso" }),
    );
    const evaluation = await addEvaluation(
      "alfa",
      FOREIGN_TP,
      null,
      form({ riskLevel: "low", evaluatedAt: "2026-01-01", validUntil: "2026-12-31" }),
    );
    expect(person).toMatchObject({ ok: false });
    expect(evaluation).toMatchObject({ ok: false });
    expect(state.calls.some((c) => c.op === "insert")).toBe(false);
  });
  it("un identificador que no es UUID se rechaza antes de consultar", async () => {
    const r = await updateThirdParty("alfa", "1 or 1=1", null, form(base));
    expect(r).toMatchObject({ ok: false });
    expect(state.calls).toHaveLength(0);
  });
});

async function xlsx(rows: string[][]) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Terceros");
  sheet.addRow([
    "Tipo de persona",
    "Tipo de tercero",
    "País",
    "Tipo de documento",
    "Documento tributario",
    "Razón social o nombre completo",
  ]);
  rows.forEach((r) => sheet.addRow(r));
  const buffer = await wb.xlsx.writeBuffer();
  return new File([buffer], "terceros.xlsx");
}

describe("importación desde Excel", () => {
  it("importa solo las filas válidas en la empresa del espacio y omite duplicados", async () => {
    const file = await xlsx([
      ["Jurídica", "Proveedor", "PE", "RUC", "20123456789", "Servicios Andinos"],
      ["Jurídica", "Proveedor", "PE", "RUC", "20555555555", "Proveedor Nuevo SAC"],
      ["Jurídica", "Proveedor", "PE", "RUC", "999", "RUC inválido"],
    ]);
    const data = new FormData();
    data.append("file", file);
    const r = await importThirdParties("alfa", null, data);
    expect(r).toMatchObject({
      ok: true,
      data: { total: 3, imported: 1, duplicates: 1, invalid: 1, dryRun: false },
    });
    const inserts = state.calls.filter((c) => c.op === "insert");
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.payload).toEqual([
      expect.objectContaining({ organization_id: ORG_A, tax_id: "20555555555" }),
    ]);
  });
  it("«solo validar» no guarda nada", async () => {
    const data = new FormData();
    data.append(
      "file",
      await xlsx([["Jurídica", "Proveedor", "PE", "RUC", "20555555555", "Proveedor Nuevo SAC"]]),
    );
    data.append("dryRun", "on");
    const r = await importThirdParties("alfa", null, data);
    expect(r).toMatchObject({ ok: true, data: { dryRun: true, imported: 0 } });
    expect(state.calls.some((c) => c.op === "insert")).toBe(false);
  });
  it("exige permiso de crear y rechaza archivos que no son Excel", async () => {
    state.permissions = ["third_parties.view"];
    const data = new FormData();
    data.append("file", new File(["a,b"], "x.xlsx"));
    expect(await importThirdParties("alfa", null, data)).toMatchObject({ ok: false });
    state.permissions = ["third_parties.create"];
    expect(await importThirdParties("alfa", null, data)).toMatchObject({
      ok: false,
      error: expect.stringContaining("Excel"),
    });
  });
});
