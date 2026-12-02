import { FileText, Handshake, Hourglass, Users } from "lucide-react";
import { PageHeader } from "@/components/feedback/page-header";
import { StatCard } from "@/components/feedback/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrgContext } from "@/lib/auth/session";
import { getOrganizationStats } from "@/modules/third-parties/queries";

export const metadata = { title: "Inicio" };

export default async function OrganizationHomePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  const stats = await getOrganizationStats(ctx.organization.id);
  const ddEnabled = ctx.enabledModules.includes("third_party_dd");

  return (
    <>
      <PageHeader
        title={`Bienvenido a ${ctx.organization.name}`}
        description="Resumen de su programa de cumplimiento."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Terceros" value={stats.thirdParties} icon={Handshake} />
        <StatCard label="En revisión" value={stats.inReview} icon={Hourglass} />
        <StatCard label="Documentos" value={stats.documents} icon={FileText} />
        <StatCard label="Usuarios activos" value={stats.members} icon={Users} />
      </div>
      {!ddEnabled ? (
        <Card>
          <CardHeader>
            <CardTitle>Debida diligencia de terceros</CardTitle>
            <CardDescription>
              El módulo no está activo para su organización. Contacte al administrador de la
              plataforma.
            </CardDescription>
          </CardHeader>
          <CardContent />
        </Card>
      ) : null}
    </>
  );
}
