import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/audit";
import { getOrgContext } from "@/lib/auth/session";
import { requireUser } from "@/lib/auth/user";
import { toCsv } from "@/lib/csv";
import { csvResponse, jsonError } from "@/lib/export-response";
import { createClient } from "@/lib/supabase/server";
import {
  buildExportWorkbook,
  EXPORT_HEADERS,
  exportRowValues,
} from "@/modules/third-parties/excel";
import { getThirdPartyLookups, listThirdPartiesForExport } from "@/modules/third-parties/queries";
import { parseFilters } from "@/modules/third-parties/schemas";

/** Exporta (CSV o Excel) los terceros de la empresa del espacio, respetando los filtros del listado. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requireUser();
  const ctx = await getOrgContext(slug);
  if (!ctx.permissions.has("third_parties.export")) {
    return jsonError("No tiene permiso para exportar.", 403);
  }
  if (!ctx.enabledModules.includes("third_party_dd")) {
    return jsonError("El módulo no está activo para esta empresa.", 404);
  }
  const url = new URL(request.url);
  const filters = parseFilters(Object.fromEntries(url.searchParams));
  const format = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const lookups = await getThirdPartyLookups(ctx.organization.id);
  const rows = await listThirdPartiesForExport(ctx.organization.id, filters, lookups);
  await logAuditEvent(await createClient(), {
    organizationId: ctx.organization.id,
    action: "third_parties.exported",
    entityType: "third_parties",
    metadata: { rows: rows.length, format },
  });
  if (format === "csv") {
    return csvResponse(toCsv(EXPORT_HEADERS, rows.map(exportRowValues)), `terceros-${slug}.csv`);
  }
  const file = await buildExportWorkbook(rows);
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="terceros-${slug}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
