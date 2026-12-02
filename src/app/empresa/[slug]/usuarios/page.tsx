import { PageHeader } from "@/components/feedback/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { InviteMemberForm } from "@/modules/members/components/invite-member-form";
import { MembersTable } from "@/modules/members/components/members-table";
import { listMembers, listRoles } from "@/modules/members/queries";

export const metadata = { title: "Usuarios" };

export default async function MembersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "members.read");
  const canManage = ctx.permissions.has("members.manage");
  const [members, roles] = await Promise.all([
    listMembers(ctx.organization.id),
    listRoles(ctx.organization.id),
  ]);
  const roleOptions = roles.map((r) => ({ id: r.id, name: r.name }));

  return (
    <>
      <PageHeader
        title="Usuarios"
        description="Personas con acceso al portal de su organización."
      />
      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>Invitar usuario</CardTitle>
            <CardDescription>
              El usuario recibirá un correo para definir su contraseña.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InviteMemberForm slug={slug} roles={roleOptions} />
          </CardContent>
        </Card>
      ) : null}
      <MembersTable
        data={members}
        manage={canManage ? { slug, roles: roleOptions, currentUserId: ctx.userId } : undefined}
      />
    </>
  );
}
