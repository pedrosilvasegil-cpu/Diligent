import {
  Activity,
  Building2,
  CircleCheck,
  CirclePause,
  HardDrive,
  Layers,
  Users,
} from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/feedback/page-header";
import { StatCard } from "@/components/feedback/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBytes, formatDateTime } from "@/lib/utils";
import { describeAuditAction } from "@/modules/audit/labels";
import { listAuditLogs } from "@/modules/audit/queries";
import { getPlatformDashboard } from "@/modules/organizations/queries";

export const metadata = { title: "Resumen" };

export default async function AdminDashboardPage() {
  const [stats, activity] = await Promise.all([
    getPlatformDashboard(),
    listAuditLogs({ limit: 10 }),
  ]);
  const maxModuleCount = Math.max(1, ...stats.modules.map((m) => m.organizations));

  return (
    <>
      <PageHeader
        title="Resumen de la plataforma"
        description="Indicadores globales. Solo muestra conteos: el contenido de cada empresa es confidencial."
        actions={
          <Button asChild>
            <Link href="/admin/organizaciones/nueva">Nueva organización</Link>
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Empresas registradas" value={stats.organizations} icon={Building2} />
        <StatCard label="Empresas activas" value={stats.activeOrganizations} icon={CircleCheck} />
        <StatCard
          label="Empresas suspendidas"
          value={stats.suspendedOrganizations}
          icon={CirclePause}
        />
        <StatCard
          label="Usuarios registrados"
          value={stats.users}
          icon={Users}
          hint={`${stats.activeUsers} con cuenta activa`}
        />
        <StatCard
          label="Módulos habilitados"
          value={stats.enabledModules}
          icon={Layers}
          hint="Activaciones de módulos de negocio"
        />
        <StatCard
          label="Almacenamiento"
          value={formatBytes(stats.storageBytes)}
          icon={HardDrive}
          hint={`${stats.documents} documentos`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Módulos por empresa</CardTitle>
            <CardDescription>Empresas con cada módulo habilitado.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {stats.modules.length ? (
              stats.modules.map((m) => (
                <div key={m.key} className="space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span>{m.name}</span>
                    <span className="text-navy-900 font-medium tabular-nums">
                      {m.organizations}
                    </span>
                  </div>
                  <div className="bg-muted h-2 overflow-hidden rounded-full">
                    <div
                      className="bg-primary h-full rounded-full"
                      style={{ width: `${(m.organizations / maxModuleCount) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground text-sm">No hay módulos de negocio definidos.</p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Actividad reciente</CardTitle>
            <CardDescription>
              Últimos eventos de administración (empresas, usuarios, módulos y roles).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {activity.length ? (
              <ul className="divide-y">
                {activity.map((a) => (
                  <li key={a.id} className="flex items-start gap-3 py-2.5 text-sm">
                    <Activity
                      className="text-muted-foreground mt-0.5 size-4 shrink-0"
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-navy-900 font-medium">{describeAuditAction(a.action)}</p>
                      <p className="text-muted-foreground truncate">
                        {a.actor}
                        {a.organizationName ? ` · ${a.organizationName}` : ""}
                      </p>
                    </div>
                    <time className="text-muted-foreground text-xs whitespace-nowrap">
                      {formatDateTime(a.createdAt)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">Aún no hay actividad registrada.</p>
            )}
            <div className="pt-3">
              <Link href="/admin/auditoria" className="text-primary text-sm hover:underline">
                Ver auditoría completa
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
