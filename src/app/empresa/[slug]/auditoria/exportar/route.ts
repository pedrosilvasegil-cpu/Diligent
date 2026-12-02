import { logAuditEvent } from "@/lib/audit";
import { requireUser } from "@/lib/auth/user";
import { toCsv } from "@/lib/csv";
import { csvResponse, jsonError } from "@/lib/export-response";
import { getOrgContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listAuditLogs } from "@/modules/audit/queries";

/**
 * Exporta la auditoría de la empresa del espacio actual (audit.export).
 * Nivel 2 de control: el servidor verifica el permiso; RLS vuelve a filtrar por empresa.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requireUser();
  const ctx = await getOrgContext(slug);
  if (!ctx.permissions.has("audit.export"))
    return jsonError("No tiene permiso para exportar.", 403);

  const logs = await listAuditLogs({ organizationId: ctx.organization.id, limit: 5000 });
  const csv = toCsv(
    ["Fecha (UTC)", "Usuario", "Acción", "Entidad", "Identificador", "Detalle"],
    logs.map((l) => [l.createdAt, l.actor, l.action, l.entityType, l.entityId, l.metadata]),
  );
  await logAuditEvent(await createClient(), {
    organizationId: ctx.organization.id,
    action: "audit.exported",
    entityType: "audit_logs",
    metadata: { rows: logs.length },
  });
  return csvResponse(csv, `auditoria-${slug}.csv`);
}
