import ExcelJS from "exceljs";
import {
  buildExportWorkbook,
  buildImportTemplate,
  IMPORT_COLUMNS,
  parseImportWorkbook,
  validateImportRows,
  type ImportLookups,
  type RawImportRow,
} from "./excel";

/** Dos empresas ficticias con catálogos propios (los identificadores nunca se comparten). */
const ALFA: ImportLookups = {
  types: [
    { id: "a0000000-0000-4000-8000-000000000001", name: "Proveedor", isActive: true },
    { id: "a0000000-0000-4000-8000-000000000002", name: "Otro", isActive: true },
    { id: "a0000000-0000-4000-8000-000000000003", name: "Cliente", isActive: false },
  ],
  units: [{ id: "a0000000-0000-4000-8000-0000000000u1", name: "Minería" }].map((u) => ({
    ...u,
    id: "a0000000-0000-4000-8000-0000000000a1",
  })),
  areas: [{ id: "a0000000-0000-4000-8000-0000000000a2", name: "Compras" }],
  members: [{ id: "a0000000-0000-4000-8000-0000000000a3", email: "ana@alfa.test" }],
  existing: [{ taxId: "20123456789", country: "PE", name: "Servicios Andinos S.A.C." }],
};
const BETA: ImportLookups = {
  types: [{ id: "b0000000-0000-4000-8000-000000000001", name: "Proveedor", isActive: true }],
  units: [],
  areas: [],
  members: [],
  existing: [],
};

const empty = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c.key, ""])) as Record<
  (typeof IMPORT_COLUMNS)[number]["key"],
  string
>;
const row = (rowNumber: number, v: Partial<typeof empty>): RawImportRow => ({
  ...empty,
  rowNumber,
  ...v,
});

async function workbook(rows: string[][], headers: string[] = IMPORT_COLUMNS.map((c) => c.header)) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Terceros");
  sheet.addRow(headers);
  rows.forEach((r) => sheet.addRow(r));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

describe("lectura del Excel de importación", () => {
  it("lee las filas por encabezado y omite filas vacías", async () => {
    const buffer = await workbook([
      [
        "Jurídica",
        "Proveedor",
        "PE",
        "RUC",
        "20999999991",
        "Nuevo Proveedor SAC",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
      ],
      [],
      ["Natural", "Otro", "", "", "", "Juan Pérez", "", "", "", "", "", "", "", "", "", ""],
    ]);
    const parsed = await parseImportWorkbook(buffer);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.rows).toHaveLength(2);
      expect(parsed.rows[0]).toMatchObject({
        rowNumber: 2,
        name: "Nuevo Proveedor SAC",
        taxId: "20999999991",
      });
      expect(parsed.rows[1]?.rowNumber).toBe(4);
    }
  });
  it("rechaza archivos que no son Excel o sin la columna de nombre", async () => {
    expect(
      (await parseImportWorkbook(new TextEncoder().encode("a,b").buffer as ArrayBuffer)).ok,
    ).toBe(false);
    const sinNombre = await parseImportWorkbook(await workbook([["x"]], ["Otra cosa"]));
    expect(sinNombre.ok).toBe(false);
  });
  it("la plantilla generada se puede leer de vuelta", async () => {
    const buffer = await buildImportTemplate({ types: ALFA.types });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(wb.getWorksheet("Terceros")?.getRow(1).getCell(6).value).toBe(
      "Razón social o nombre completo",
    );
    expect(wb.getWorksheet("Instrucciones")).toBeDefined();
  });
});

describe("validación de importación por empresa", () => {
  const file = [
    row(2, {
      personType: "Jurídica",
      type: "Proveedor",
      country: "PE",
      taxIdType: "RUC",
      taxId: "20-123456789",
      name: "Servicios Andinos SAC",
    }),
    row(3, {
      personType: "Jurídica",
      type: "Proveedor",
      country: "PE",
      taxIdType: "RUC",
      taxId: "20555555555",
      name: "Nuevo Proveedor SAC",
      businessUnit: "minería",
      area: "Compras",
      owner: "ANA@alfa.test",
    }),
    row(4, {
      personType: "Jurídica",
      type: "Proveedor",
      country: "PE",
      taxIdType: "RUC",
      taxId: "20555555555",
      name: "Repetido en archivo",
    }),
    row(5, { type: "Cliente", name: "Tipo inactivo" }),
    row(6, { type: "Proveedor", name: "X" }),
    row(7, { type: "Proveedor", name: "País malo", country: "ZZ" }),
    row(8, { type: "Proveedor", name: "Unidad ajena", businessUnit: "Unidad de Beta" }),
  ];

  it("en Alfa detecta duplicados contra la base y dentro del archivo", () => {
    const r = validateImportRows(file, ALFA);
    expect(r.map((x) => x.status)).toEqual([
      "duplicate",
      "valid",
      "duplicate",
      "invalid",
      "invalid",
      "invalid",
      "invalid",
    ]);
    expect(r[1]?.data).toMatchObject({
      typeId: ALFA.types[0]?.id,
      businessUnitId: ALFA.units[0]?.id,
      requestingAreaId: ALFA.areas[0]?.id,
      ownerMembershipId: ALFA.members[0]?.id,
    });
    expect(r[3]?.errors.join(" ")).toContain("inactivo");
  });

  it("en Beta el mismo documento NO es duplicado: los datos de Alfa no se consultan", () => {
    const r = validateImportRows([file[0] as RawImportRow], BETA);
    expect(r[0]?.status).toBe("valid");
    expect(r[0]?.data?.typeId).toBe(BETA.types[0]?.id);
  });

  it("un nombre repetido sin documento se marca duplicado", () => {
    const r = validateImportRows(
      [
        row(2, { type: "Proveedor", name: "Servicios Andinos" }),
        row(3, { type: "Proveedor", name: "Servicios Andinos" }),
      ],
      { ...ALFA, existing: [] },
    );
    expect(r.map((x) => x.status)).toEqual(["valid", "duplicate"]);
  });

  it("exige tipo de persona reconocible y aplica la validación del RUC", () => {
    const r = validateImportRows(
      [
        row(2, { personType: "Mixta", type: "Proveedor", name: "Persona rara" }),
        row(3, {
          type: "Proveedor",
          name: "RUC malo",
          country: "PE",
          taxIdType: "RUC",
          taxId: "123",
        }),
      ],
      ALFA,
    );
    expect(r.every((x) => x.status === "invalid")).toBe(true);
  });
});

describe("exportación a Excel", () => {
  it("neutraliza fórmulas en celdas de texto", async () => {
    const buffer = await buildExportWorkbook([
      {
        name: '=HYPERLINK("http://x")',
        tradeName: null,
        personType: "Jurídica",
        type: "Proveedor",
        country: "PE",
        taxIdType: "RUC",
        taxId: "20123456789",
        economicActivity: null,
        address: null,
        city: null,
        contactName: null,
        contactEmail: null,
        contactPhone: null,
        businessUnit: null,
        area: null,
        owner: null,
        status: "draft",
        risk: null,
        lastDueDiligence: null,
        validUntil: null,
      },
    ]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(wb.getWorksheet("Terceros")?.getRow(2).getCell(1).value).toBe(
      '\'=HYPERLINK("http://x")',
    );
  });
});
