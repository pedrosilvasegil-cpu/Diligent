import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/feedback/page-header";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { listRoles } from "@/modules/members/queries";
import { PermissionMatrixEditor } from "@/modules/roles/components/permission-matrix-editor";

export const metadata = { title: "Editar rol" };

export default async function EditRolePage({
  params,
}: {
  params: Promise<{ slug: string; roleId: string }>;
}) {
  const { slug, roleId } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "roles.edit");
  if (!z.uuid().safeParse(roleId).success) notFound();
  // listRoles filtra por empresa: el ID de un rol de otra empresa no se encuentra.
  const role = (await listRoles(ctx.organization.id)).find((r) => r.id === roleId);
  if (!role || role.is_system) notFound();
  return (
    <>
      <PageHeader
        title={`Editar rol: ${role.name}`}
        description="Los cambios aplican a todos sus usuarios."
      />
      <PermissionMatrixEditor slug={slug} role={role} grantable={ctx.permissions.toArray()} />
    </>
  );
}
