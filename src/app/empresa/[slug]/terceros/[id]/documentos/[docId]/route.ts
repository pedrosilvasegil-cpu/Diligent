import { NextResponse } from "next/server";
import { z } from "zod";
import { logAuditEvent } from "@/lib/audit";
import { getOrgContext } from "@/lib/auth/session";
import { requireUser } from "@/lib/auth/user";
import { jsonError } from "@/lib/export-response";
import { createClient } from "@/lib/supabase/server";

/** Descarga un documento del tercero mediante URL firmada de corta duración. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; id: string; docId: string }> },
) {
  const { slug, id, docId } = await params;
  await requireUser();
  const ctx = await getOrgContext(slug);
  if (!ctx.enabledModules.includes("third_party_dd")) {
    return jsonError("El módulo no está activo para esta empresa.", 404);
  }
  if (!ctx.permissions.has("documents.view") || !ctx.permissions.has("third_parties.view")) {
    return jsonError("No tiene permiso para ver documentos.", 403);
  }
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(docId).success) {
    return jsonError("Documento no encontrado.", 404);
  }
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, storage_path, file_name")
    .eq("organization_id", ctx.organization.id)
    .eq("third_party_id", id)
    .eq("id", docId)
    .maybeSingle();
  if (!doc) return jsonError("Documento no encontrado.", 404);
  const { data, error } = await supabase.storage
    .from("documents")
    .createSignedUrl(doc.storage_path, 60, { download: doc.file_name });
  if (error || !data) return jsonError("No se pudo generar la descarga.", 500);
  await logAuditEvent(supabase, {
    organizationId: ctx.organization.id,
    action: "documents.downloaded",
    entityType: "documents",
    entityId: doc.id,
    metadata: { third_party_id: id },
  });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "no-store" } });
}
