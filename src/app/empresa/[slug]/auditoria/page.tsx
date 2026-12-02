import { PageHeader } from "@/components/feedback/page-header";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { AuditTable } from "@/modules/audit/components/audit-table";
import { listAuditLogs } from "@/modules/audit/queries";

export const metadata = { title: "Auditoría" };

export default async function OrganizationAuditPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "audit.read");
  const logs = await listAuditLogs({ organizationId: ctx.organization.id, limit: 500 });
  return (
    <>
      <PageHeader
        title="Auditoría"
        description="Registro inmutable de cambios y eventos de su organización."
      />
      <AuditTable data={logs} />
    </>
  );
}
