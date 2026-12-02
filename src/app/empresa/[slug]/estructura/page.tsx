import { PageHeader } from "@/components/feedback/page-header";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { StructurePanel } from "@/modules/structure/components/structure-panel";
import { listAreas, listBusinessUnits } from "@/modules/structure/queries";

export const metadata = { title: "Unidades y áreas" };

export default async function StructurePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "org_structure.view");
  const [units, areas] = await Promise.all([
    listBusinessUnits(ctx.organization.id),
    listAreas(ctx.organization.id),
  ]);
  return (
    <>
      <PageHeader
        title="Unidades y áreas"
        description="Estructura organizacional de su empresa: unidades de negocio, áreas y departamentos."
      />
      <StructurePanel
        slug={slug}
        units={units}
        areas={areas}
        can={{
          create: ctx.permissions.has("org_structure.create"),
          edit: ctx.permissions.has("org_structure.edit"),
          delete: ctx.permissions.has("org_structure.delete"),
        }}
      />
    </>
  );
}
