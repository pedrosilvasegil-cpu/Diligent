import { PageHeader } from "@/components/feedback/page-header";
import { AuditTable } from "@/modules/audit/components/audit-table";
import { listAuditLogs } from "@/modules/audit/queries";

export const metadata = { title: "Auditoría global" };

export default async function AdminAuditPage() {
  const logs = await listAuditLogs({ limit: 500 });
  return (
    <>
      <PageHeader
        title="Auditoría global"
        description="Últimos 500 eventos de todas las organizaciones."
      />
      <AuditTable data={logs} showOrganization />
    </>
  );
}
