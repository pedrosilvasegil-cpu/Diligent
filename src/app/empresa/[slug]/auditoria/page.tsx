import Link from "next/link";
import { PageHeader } from "@/components/feedback/page-header";
import { Button } from "@/components/ui/button";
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
  requirePermission(ctx, "audit.view");
  const logs = await listAuditLogs({ organizationId: ctx.organization.id, limit: 500 });
  return (
    <>
      <PageHeader
        title="Auditoría"
        description="Registro inmutable de cambios y eventos de su organización."
        actions={
          ctx.permissions.has("audit.export") ? (
            <Button asChild variant="outline">
              <Link href={`/empresa/${slug}/auditoria/exportar`} prefetch={false}>
                Exportar CSV
              </Link>
            </Button>
          ) : undefined
        }
      />
      <AuditTable data={logs} />
    </>
  );
}
