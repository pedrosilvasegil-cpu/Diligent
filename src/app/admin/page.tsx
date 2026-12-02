import { Building2, CircleCheck, Handshake, Users } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/feedback/page-header";
import { StatCard } from "@/components/feedback/stat-card";
import { Button } from "@/components/ui/button";
import { getPlatformStats } from "@/modules/organizations/queries";

export const metadata = { title: "Resumen" };

export default async function AdminDashboardPage() {
  const stats = await getPlatformStats();
  return (
    <>
      <PageHeader
        title="Resumen de la plataforma"
        description="Indicadores globales de todas las empresas clientes."
        actions={
          <Button asChild>
            <Link href="/admin/organizaciones/nueva">Nueva organización</Link>
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Organizaciones" value={stats.organizations} icon={Building2} />
        <StatCard
          label="Organizaciones activas"
          value={stats.activeOrganizations}
          icon={CircleCheck}
        />
        <StatCard label="Usuarios" value={stats.users} icon={Users} />
        <StatCard label="Terceros registrados" value={stats.thirdParties} icon={Handshake} />
      </div>
    </>
  );
}
