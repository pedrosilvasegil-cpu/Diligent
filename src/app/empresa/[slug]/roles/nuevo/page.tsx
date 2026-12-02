import { PageHeader } from "@/components/feedback/page-header";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { PermissionMatrixEditor } from "@/modules/roles/components/permission-matrix-editor";

export const metadata = { title: "Nuevo rol" };

export default async function NewRolePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "roles.create");
  return (
    <>
      <PageHeader title="Nuevo rol" description="Defina qué puede hacer en cada módulo." />
      <PermissionMatrixEditor slug={slug} grantable={ctx.permissions.toArray()} />
    </>
  );
}
