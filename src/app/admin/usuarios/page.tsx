import { PageHeader } from "@/components/feedback/page-header";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { AccountsTable } from "@/modules/auth/components/accounts-table";
import { listAccounts } from "@/modules/auth/queries";

export const metadata = { title: "Usuarios" };

export default async function AdminUsersPage() {
  const admin = await requirePlatformAdmin();
  const accounts = await listAccounts();
  return (
    <>
      <PageHeader
        title="Usuarios de la plataforma"
        description="Estado de cada cuenta. Una cuenta bloqueada o inactiva pierde de inmediato el acceso a todos los datos."
      />
      <AccountsTable data={accounts} currentUserId={admin.id} />
    </>
  );
}
