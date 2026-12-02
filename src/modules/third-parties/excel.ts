import ExcelJS from "exceljs";
import { COUNTRIES } from "@/lib/countries";
import { validateTaxId } from "@/lib/tax-id";
import { normalizeName, normalizeTaxId } from "./normalize";
import { thirdPartyBaseSchema, TAX_ID_KINDS } from "./schemas";

/** Columnas de la plantilla de importación (el orden no importa: se leen por encabezado). */
export const IMPORT_COLUMNS = [
  { key: "personType", header: "Tipo de persona", hint: "Natural o Jurídica", width: 18 },
  {
    key: "type",
    header: "Tipo de tercero",
    hint: "Proveedor, Cliente, Socio comercial, Intermediario, Otro o un tipo propio",
    width: 22,
  },
  { key: "country", header: "País", hint: "Código ISO de 2 letras (PE, CO, MX…)", width: 10 },
  {
    key: "taxIdType",
    header: "Tipo de documento",
    hint: "RUC, NIT, RFC, CUIT, RUT, CIF, EIN, DNI, PASSPORT u OTHER",
    width: 18,
  },
  { key: "taxId", header: "Documento tributario", hint: "Sin guiones ni puntos", width: 22 },
  { key: "name", header: "Razón social o nombre completo", hint: "Obligatorio", width: 36 },
  { key: "tradeName", header: "Nombre comercial", hint: "", width: 26 },
  { key: "economicActivity", header: "Actividad económica", hint: "", width: 30 },
  { key: "address", header: "Dirección", hint: "", width: 32 },
  { key: "city", header: "Ciudad", hint: "", width: 16 },
  { key: "contactName", header: "Contacto", hint: "", width: 24 },
  { key: "contactEmail", header: "Correo de contacto", hint: "", width: 28 },
  { key: "contactPhone", header: "Teléfono", hint: "", width: 16 },
  {
    key: "businessUnit",
    header: "Unidad de negocio",
    hint: "Nombre exacto de una unidad de la empresa",
    width: 22,
  },
  {
    key: "area",
    header: "Área solicitante",
    hint: "Nombre exacto de un área de la empresa",
    width: 22,
  },
  {
    key: "owner",
    header: "Responsable interno",
    hint: "Correo de un usuario de la empresa",
    width: 28,
  },
] as const;

export type ImportKey = (typeof IMPORT_COLUMNS)[number]["key"];
export type RawImportRow = { rowNumber: number } & Record<ImportKey, string>;

export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    if ("richText" in value) return value.richText.map((r) => r.text).join("");
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("result" in value && value.result != null)
      return cellText(value.result as ExcelJS.CellValue);
    return "";
  }
  return String(value).trim();
}

const headerIndex = new Map<string, ImportKey>(
  IMPORT_COLUMNS.map((c) => [normalizeHeader(c.header), c.key]),
);
function normalizeHeader(h: string) {
  return (normalizeName(h) ?? h).replace(/\s+/g, " ");
}

export type ParseResult = { ok: true; rows: RawImportRow[] } | { ok: false; error: string };

/** Lee el primer libro de la hoja "Terceros" (o la primera hoja) y devuelve las filas con datos. */
export async function parseImportWorkbook(buffer: ArrayBuffer): Promise<ParseResult> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    return { ok: false, error: "El archivo no es un libro de Excel (.xlsx) válido." };
  }
  const sheet = workbook.getWorksheet("Terceros") ?? workbook.worksheets[0];
  if (!sheet) return { ok: false, error: "El libro no contiene hojas." };

  const headerRow = sheet.getRow(1);
  const columnOf = new Map<ImportKey, number>();
  headerRow.eachCell((cell, col) => {
    const key = headerIndex.get(normalizeHeader(cellText(cell.value)));
    if (key && !columnOf.has(key)) columnOf.set(key, col);
  });
  if (!columnOf.has("name")) {
    return {
      ok: false,
      error: "No se encontró la columna «Razón social o nombre completo». Use la plantilla.",
    };
  }
  const rows: RawImportRow[] = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const raw = { rowNumber: r } as RawImportRow;
    let any = false;
    for (const col of IMPORT_COLUMNS) {
      const idx = columnOf.get(col.key);
      const text = idx ? cellText(row.getCell(idx).value) : "";
      raw[col.key] = text;
      if (text) any = true;
    }
    if (any) rows.push(raw);
    if (rows.length > MAX_IMPORT_ROWS) {
      return { ok: false, error: `El archivo supera el máximo de ${MAX_IMPORT_ROWS} filas.` };
    }
  }
  if (rows.length === 0) return { ok: false, error: "El archivo no contiene filas con datos." };
  return { ok: true, rows };
}

export interface ImportLookups {
  types: { id: string; name: string; isActive: boolean }[];
  units: { id: string; name: string }[];
  areas: { id: string; name: string }[];
  members: { id: string; email: string }[];
  /** Terceros que ya existen en LA empresa (nunca de otras). */
  existing: { taxId: string | null; country: string | null; name: string | null }[];
}

export interface ImportRowResult {
  rowNumber: number;
  name: string;
  status: "valid" | "invalid" | "duplicate";
  errors: string[];
  /** Datos listos para insertar (solo si status = valid). */
  data?: ReturnType<typeof thirdPartyBaseSchema.parse>;
}

const PERSON_ALIASES: Record<string, "natural" | "legal"> = {
  natural: "natural",
  "persona natural": "natural",
  juridica: "legal",
  "persona juridica": "legal",
  legal: "legal",
};

/**
 * Valida cada fila con las mismas reglas que el formulario y detecta duplicados:
 * contra los terceros de la empresa y dentro del propio archivo. Función pura.
 */
export function validateImportRows(
  rows: RawImportRow[],
  lookups: ImportLookups,
): ImportRowResult[] {
  const byName = <T extends { name: string }>(list: T[]) =>
    new Map(list.map((x) => [normalizeName(x.name) ?? x.name.toLowerCase(), x]));
  const types = byName(lookups.types.filter((t) => t.isActive));
  const units = byName(lookups.units);
  const areas = byName(lookups.areas);
  const members = new Map(lookups.members.map((m) => [m.email.toLowerCase(), m]));

  const seenTax = new Set(
    lookups.existing.flatMap((e) =>
      e.taxId ? [`${e.country ?? ""}|${normalizeTaxId(e.taxId)}`] : [],
    ),
  );
  const seenNames = new Set(
    lookups.existing.flatMap((e) => (e.name ? [normalizeName(e.name)] : [])),
  );
  const fileTax = new Set<string>();

  return rows.map((row): ImportRowResult => {
    const errors: string[] = [];
    const person =
      PERSON_ALIASES[normalizeName(row.personType) ?? ""] ?? (row.personType ? undefined : "legal");
    if (!person) errors.push("Tipo de persona: use Natural o Jurídica.");

    const typeKey = normalizeName(row.type ?? "") ?? "";
    const type = row.type ? types.get(typeKey) : types.get("otro");
    if (!type) errors.push(`Tipo de tercero «${row.type}» no existe o está inactivo.`);

    const country = row.country.toUpperCase();
    if (country && !COUNTRIES[country])
      errors.push(`País «${row.country}» no es un código ISO válido.`);

    const taxIdType = row.taxIdType ? row.taxIdType.toUpperCase() : "";
    if (taxIdType && !(TAX_ID_KINDS as readonly string[]).includes(taxIdType)) {
      errors.push(`Tipo de documento «${row.taxIdType}» no es válido.`);
    }
    const unit = row.businessUnit ? units.get(normalizeName(row.businessUnit) ?? "") : null;
    if (row.businessUnit && !unit)
      errors.push(`Unidad de negocio «${row.businessUnit}» no existe en la empresa.`);
    const area = row.area ? areas.get(normalizeName(row.area) ?? "") : null;
    if (row.area && !area) errors.push(`Área «${row.area}» no existe en la empresa.`);
    const owner = row.owner ? members.get(row.owner.toLowerCase()) : null;
    if (row.owner && !owner) errors.push(`Responsable «${row.owner}» no es usuario de la empresa.`);

    const parsed = thirdPartyBaseSchema.safeParse({
      personType: person ?? "legal",
      typeId: type?.id ?? "",
      country,
      taxIdType: taxIdType || null,
      taxId: row.taxId,
      name: row.name,
      tradeName: row.tradeName,
      economicActivity: row.economicActivity,
      address: row.address,
      city: row.city,
      contactName: row.contactName,
      contactEmail: row.contactEmail,
      contactPhone: row.contactPhone,
      businessUnitId: unit?.id ?? "",
      requestingAreaId: area?.id ?? "",
      ownerMembershipId: owner?.id ?? "",
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        // El tipo ya se informó con un mensaje más claro.
        if (issue.path[0] === "typeId" && errors.some((e) => e.startsWith("Tipo de tercero")))
          continue;
        errors.push(issue.message);
      }
    } else {
      const taxError = validateTaxId(parsed.data.taxId, parsed.data.taxIdType, parsed.data.country);
      if (taxError) errors.push(taxError);
    }
    if (errors.length > 0 || !parsed.success) {
      return { rowNumber: row.rowNumber, name: row.name, status: "invalid", errors };
    }

    const tax = normalizeTaxId(parsed.data.taxId);
    const taxKey = tax ? `${parsed.data.country ?? ""}|${tax}` : null;
    const nameKey = normalizeName(parsed.data.name);
    const dupErrors: string[] = [];
    if (taxKey && seenTax.has(taxKey))
      dupErrors.push("Ya existe un tercero con ese documento en la empresa.");
    if (taxKey && fileTax.has(taxKey)) dupErrors.push("Documento repetido dentro del archivo.");
    if (!taxKey && nameKey && seenNames.has(nameKey))
      dupErrors.push("Ya existe un tercero con ese nombre en la empresa.");
    if (dupErrors.length > 0) {
      return { rowNumber: row.rowNumber, name: row.name, status: "duplicate", errors: dupErrors };
    }
    if (taxKey) fileTax.add(taxKey);
    else if (nameKey) seenNames.add(nameKey);
    return {
      rowNumber: row.rowNumber,
      name: row.name,
      status: "valid",
      errors: [],
      data: parsed.data,
    };
  });
}

/** Genera la plantilla de importación con instrucciones y listas desplegables. */
export async function buildImportTemplate(lookups: Pick<ImportLookups, "types">): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Diligent";
  const sheet = wb.addWorksheet("Terceros", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = IMPORT_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } };
  IMPORT_COLUMNS.forEach((c, i) => {
    if (c.hint) header.getCell(i + 1).note = c.hint;
  });
  for (let r = 2; r <= 501; r++) {
    sheet.getCell(r, 1).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"Natural,Jurídica"'],
    };
  }
  const guide = wb.addWorksheet("Instrucciones");
  guide.columns = [{ width: 34 }, { width: 90 }];
  guide.addRow(["Importación masiva de terceros"]).font = { bold: true, size: 14 };
  guide.addRow(["Máximo de filas", String(MAX_IMPORT_ROWS)]);
  guide.addRow([
    "Duplicados",
    "Se omiten los terceros cuyo documento (país + documento normalizado) ya exista en la empresa o se repita en el archivo.",
  ]);
  guide.addRow([]);
  for (const c of IMPORT_COLUMNS) guide.addRow([c.header, c.hint || "Opcional"]);
  guide.addRow([]);
  guide.addRow([
    "Tipos de tercero disponibles",
    lookups.types
      .filter((t) => t.isActive)
      .map((t) => t.name)
      .join(", "),
  ]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export interface ExportRow {
  name: string;
  tradeName: string | null;
  personType: string;
  type: string;
  country: string | null;
  taxIdType: string | null;
  taxId: string | null;
  economicActivity: string | null;
  address: string | null;
  city: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  businessUnit: string | null;
  area: string | null;
  owner: string | null;
  status: string;
  risk: string | null;
  lastDueDiligence: string | null;
  validUntil: string | null;
}

export const EXPORT_HEADERS = [
  "Razón social o nombre",
  "Nombre comercial",
  "Tipo de persona",
  "Tipo de tercero",
  "País",
  "Tipo de documento",
  "Documento tributario",
  "Actividad económica",
  "Dirección",
  "Ciudad",
  "Contacto",
  "Correo de contacto",
  "Teléfono",
  "Unidad de negocio",
  "Área solicitante",
  "Responsable interno",
  "Estado",
  "Nivel de riesgo",
  "Última debida diligencia",
  "Vigente hasta",
] as const;

export function exportRowValues(r: ExportRow): (string | null)[] {
  return [
    r.name,
    r.tradeName,
    r.personType,
    r.type,
    r.country,
    r.taxIdType,
    r.taxId,
    r.economicActivity,
    r.address,
    r.city,
    r.contactName,
    r.contactEmail,
    r.contactPhone,
    r.businessUnit,
    r.area,
    r.owner,
    r.status,
    r.risk,
    r.lastDueDiligence,
    r.validUntil,
  ];
}

/** Excel de exportación. Las celdas de texto que parecen fórmulas se neutralizan con una comilla. */
export async function buildExportWorkbook(rows: ExportRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Diligent";
  const sheet = wb.addWorksheet("Terceros", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = EXPORT_HEADERS.map((h) => ({ header: h, width: Math.max(14, h.length + 2) }));
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } };
  for (const r of rows) {
    sheet.addRow(exportRowValues(r).map((v) => (v && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v)));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
