import "server-only";
import { logger } from "@/lib/logger";
import type { ServerSupabaseClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

/**
 * Registra un evento de aplicación en public.audit_logs.
 *
 * Los cambios de datos se auditan automáticamente con triggers en la base de
 * datos; esta función es para eventos sin cambio de fila (inicio de sesión,
 * invitaciones, descargas, exportaciones). Un fallo de auditoría se registra
 * en el log pero no interrumpe la operación del usuario.
 */
export async function logAuditEvent(
  supabase: ServerSupabaseClient,
  event: {
    organizationId: string | null;
    action: `${string}.${string}`;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, Json>;
  },
) {
  const { error } = await supabase.rpc("log_audit_event", {
    p_organization_id: event.organizationId,
    p_action: event.action,
    p_entity_type: event.entityType,
    p_entity_id: event.entityId ?? null,
    p_metadata: event.metadata ?? {},
  });
  if (error) logger.error("audit.log_failed", { error, action: event.action });
}
