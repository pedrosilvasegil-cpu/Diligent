import "server-only";
import { createClient } from "@/lib/supabase/server";

export interface AuditQuery {
  organizationId?: string;
  actorId?: string;
  limit?: number;
}

/** Últimos eventos de auditoría visibles para el usuario (RLS filtra por organización). */
export async function listAuditLogs({ organizationId, actorId, limit = 200 }: AuditQuery = {}) {
  const supabase = await createClient();
  let query = supabase
    .from("audit_logs")
    .select(
      "id, organization_id, action, entity_type, entity_id, metadata, created_at, actor:profiles!audit_logs_actor_id_fkey(email, full_name), organization:organizations!audit_logs_organization_id_fkey(name)",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (organizationId) query = query.eq("organization_id", organizationId);
  if (actorId) query = query.eq("actor_id", actorId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    createdAt: row.created_at,
    organizationName: row.organization?.name ?? null,
    // El actor puede no ser visible (p. ej. soporte de plataforma): se muestra genérico.
    actor: row.actor?.full_name ?? row.actor?.email ?? "Sistema / soporte",
    metadata: row.metadata,
  }));
}

export type AuditLogItem = Awaited<ReturnType<typeof listAuditLogs>>[number];
