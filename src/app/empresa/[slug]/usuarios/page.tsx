import { PageHeader } from "@/components/feedback/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { assignableRoles } from "@/modules/members/assignable";
import { InviteMemberForm } from "@/modules/members/components/invite-member-form";
import { MembersTable } from "@/modules/members/components/members-table";
import { listMembers, listRoles } from "@/modules/members/queries";
import { listBusinessUnits } from "@/modules/structure/queries";

export const metadata = { title: "Usuarios" };

export default async function MembersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "members.view");
  const canInvite = ctx.permissions.has("members.create");
  const canAdmin = ctx.permissions.has("members.admin");
  const canAssignUnits =
    ctx.permissions.has("members.edit") && ctx.permissions.has("org_structure.view");
  const [members, roles, units] = await Promise.all([
    listMembers(ctx.organization.id),
    listRoles(ctx.organization.id),
    canAssignUnits ? listBusinessUnits(ctx.organization.id) : Promise.resolve([]),
  ]);
  // Solo se ofrecen los roles que el usuario puede asignar (los demás los rechazaría la base de datos).
  const assignable = assignableRoles(roles, ctx.permissions, ctx.roleKey);
  const roleOptions = assignable.map((r) => ({ id: r.id, name: r.name }));

  return (
    <>
      <PageHeader
        title="Usuarios"
        description="Personas con acceso al portal de su organización."
      />
      {canInvite ? (
        <Card>
          <CardHeader>
            <CardTitle>Invitar usuario</CardTitle>
            <CardDescription>
              El usuario recibirá un correo para definir su contraseña.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InviteMemberForm
              slug={slug}
              roles={roleOptions}
              units={units.filter((u) => u.is_active).map((u) => ({ id: u.id, name: u.name }))}
            />
          </CardContent>
        </Card>
      ) : null}
      <MembersTable
        data={members}
        detailSlug={slug}
        manage={canAdmin ? { slug, roles: roleOptions, currentUserId: ctx.userId } : undefined}
      />
    </>
  );
}
