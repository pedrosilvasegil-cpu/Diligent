import { NextResponse } from "next/server";
import { getOrgContext } from "@/lib/auth/session";
import { requireUser } from "@/lib/auth/user";
import { jsonError } from "@/lib/export-response";
import { buildImportTemplate } from "@/modules/third-parties/excel";
import { getThirdPartyLookups } from "@/modules/third-parties/queries";

/** Plantilla de importación (requiere poder crear terceros en la empresa del espacio). */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requireUser();
  const ctx = await getOrgContext(slug);
  if (!ctx.permissions.has("third_parties.create")) {
    return jsonError("No tiene permiso para importar terceros.", 403);
  }
  if (!ctx.enabledModules.includes("third_party_dd")) {
    return jsonError("El módulo no está activo para esta empresa.", 404);
  }
  const { types } = await getThirdPartyLookups(ctx.organization.id);
  const file = await buildImportTemplate({ types });
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="plantilla-terceros.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
