import { logAuditEvent } from "@/lib/audit";
import { getOrgContext } from "@/lib/auth/session";
import { requireUser } from "@/lib/auth/user";
import { toCsv } from "@/lib/csv";
import { csvResponse, jsonError } from "@/lib/export-response";
import { createClient } from "@/lib/supabase/server";
import { listThirdParties } from "@/modules/third-parties/queries";

/** Exporta los terceros de la empresa del espacio actual (third_parties.export). */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requireUser();
  const ctx = await getOrgContext(slug);
  if (!ctx.permissions.has("third_parties.export")) {
    return jsonError("No tiene permiso para exportar.", 403);
  }
  if (!ctx.enabledModules.includes("third_party_dd")) {
    return jsonError("El módulo no está activo para esta empresa.", 404);
  }
  const rows = await listThirdParties(ctx.organization.id);
  const csv = toCsv(
    ["Nombre", "Documento tributario", "País", "Categoría", "Estado", "Riesgo", "Registro (UTC)"],
    rows.map((t) => [
      t.name,
      t.tax_id,
      t.country,
      t.category,
      t.status,
      t.risk_level,
      t.created_at,
    ]),
  );
  await logAuditEvent(await createClient(), {
    organizationId: ctx.organization.id,
    action: "third_parties.exported",
    entityType: "third_parties",
    metadata: { rows: rows.length },
  });
  return csvResponse(csv, `terceros-${slug}.csv`);
}
