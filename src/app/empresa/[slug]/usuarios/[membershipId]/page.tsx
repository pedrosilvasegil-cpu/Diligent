import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/feedback/page-header";
import { StatusBadge } from "@/components/feedback/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { AuditTable } from "@/modules/audit/components/audit-table";
import { listAuditLogs } from "@/modules/audit/queries";
import { MemberUnitsForm } from "@/modules/members/components/member-units-form";
import { getMember } from "@/modules/members/queries";
import { listBusinessUnits, listMembershipUnits } from "@/modules/structure/queries";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Usuario" };

export default async function MemberDetailPage({
  params,
}: {
  params: Promise<{ slug: string; membershipId: string }>;
}) {
  const { slug, membershipId } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "members.view");
  // Un identificador mal formado o de otra empresa responde 404 igual que uno inexistente.
  if (!z.uuid().safeParse(membershipId).success) notFound();
  const member = await getMember(ctx.organization.id, membershipId);
  if (!member) notFound();

  const canSeeUnits = ctx.permissions.has("org_structure.view");
  const canSeeActivity = ctx.permissions.has("audit.view");
  const [units, links, activity] = await Promise.all([
    canSeeUnits ? listBusinessUnits(ctx.organization.id) : Promise.resolve([]),
    canSeeUnits ? listMembershipUnits(ctx.organization.id, member.id) : Promise.resolve([]),
    canSeeActivity
      ? listAuditLogs({
          organizationId: ctx.organization.id,
          actorId: member.userId,
          limit: 50,
        })
      : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title={member.fullName ?? member.email}
        description={`${member.email} · ${member.roleName}`}
      />
      <Card>
        <CardHeader>
          <CardTitle>Cuenta</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-muted-foreground">Estado en la empresa</p>
            <StatusBadge status={member.status} />
          </div>
          <div>
            <p className="text-muted-foreground">Rol</p>
            <p className="font-medium">{member.roleName}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Miembro desde</p>
            <p className="font-medium">{formatDate(member.createdAt)}</p>
          </div>
        </CardContent>
      </Card>
      {canSeeUnits ? (
        <Card>
          <CardHeader>
            <CardTitle>Unidades de negocio</CardTitle>
            <CardDescription>Unidades a las que está asociado este usuario.</CardDescription>
          </CardHeader>
          <CardContent>
            <MemberUnitsForm
              slug={slug}
              membershipId={member.id}
              units={units}
              selected={links.map((l) => l.business_unit_id)}
              disabled={!ctx.permissions.has("members.edit")}
            />
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Actividad reciente</CardTitle>
          <CardDescription>Acciones registradas de este usuario en su empresa.</CardDescription>
        </CardHeader>
        <CardContent>
          {canSeeActivity ? (
            <AuditTable data={activity} />
          ) : (
            <p className="text-muted-foreground text-sm">
              Su rol no incluye la consulta de auditoría.
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
