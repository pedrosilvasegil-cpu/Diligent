import { notFound } from "next/navigation";
import { UsageBar } from "@/components/feedback/usage-bar";
import { StatusBadge } from "@/components/feedback/status-badge";
import { PageHeader } from "@/components/feedback/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBytes, formatDateTime } from "@/lib/utils";
import { MembersTable } from "@/modules/members/components/members-table";
import { describeAuditAction } from "@/modules/audit/labels";
import { listAuditLogs } from "@/modules/audit/queries";
import { listMembers } from "@/modules/members/queries";
import { activationBlockers, deactivationBlockers } from "@/modules/module-rules";
import { ModuleAvailabilityBadge } from "@/modules/organizations/components/module-availability-badge";
import { ModuleToggle } from "@/modules/organizations/components/module-toggle";
import { OrganizationAdminForm } from "@/modules/organizations/components/organization-admin-form";
import { PrimaryAdminForm } from "@/modules/organizations/components/primary-admin-form";
import { OrganizationStatusForm } from "@/modules/organizations/components/organization-status-form";
import {
  getOrganizationById,
  getOrganizationMetrics,
  listModuleCatalog,
  listOrganizationModules,
} from "@/modules/organizations/queries";

export default async function OrganizationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const organization = await getOrganizationById(id);
  if (!organization) notFound();
  const [modules, members, allMetrics, activity, allowInDevelopment] = await Promise.all([
    listOrganizationModules(id),
    listMembers(id),
    getOrganizationMetrics(),
    listAuditLogs({ organizationId: id, limit: 8 }),
    listModuleCatalog().then((c) => c.allowInDevelopment),
  ]);
  const metrics = allMetrics.get(id);
  const enabledKeys = new Set(modules.filter((m) => m.enabled).map((m) => m.key));
  const names = new Map(modules.map((m) => [m.key, m.name]));
  const candidates = members
    .filter((m) => ["owner", "admin"].includes(m.roleKey) && m.status !== "disabled")
    .map((m) => ({ userId: m.userId, label: m.fullName ?? m.email, roleName: m.roleName }));
  const primaryAdmin = members.find((m) => m.userId === organization.primary_admin_id);
  const storageLimit = organization.max_storage_mb ? organization.max_storage_mb * 1048576 : null;

  return (
    <>
      <PageHeader
        title={organization.name}
        description={`Identificador: ${organization.slug} · Creada ${formatDateTime(organization.created_at)}`}
        actions={<StatusBadge status={organization.status} />}
      />

      {organization.status === "suspended" ? (
        <Alert variant="destructive">
          <AlertTitle>Cuenta suspendida</AlertTitle>
          <AlertDescription>
            Sus usuarios no pueden acceder a ninguna funcionalidad; los registros se conservan.
            {organization.suspension_reason ? ` Motivo: ${organization.suspension_reason}.` : ""}
            {organization.suspended_at
              ? ` Desde ${formatDateTime(organization.suspended_at)}.`
              : ""}
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Indicadores operativos</CardTitle>
          <CardDescription>
            Conteos agregados. El superadministrador no accede al contenido de terceros ni de
            documentos de la empresa.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <UsageBar
              label="Usuarios (invitados + activos)"
              usedLabel={String(metrics?.membersTotal ?? 0)}
              limitLabel={organization.max_users ? String(organization.max_users) : null}
              ratio={
                organization.max_users
                  ? (metrics?.membersTotal ?? 0) / organization.max_users
                  : null
              }
            />
            <UsageBar
              label="Almacenamiento"
              usedLabel={formatBytes(metrics?.storageBytes ?? 0)}
              limitLabel={storageLimit ? formatBytes(storageLimit) : null}
              ratio={storageLimit ? (metrics?.storageBytes ?? 0) / storageLimit : null}
            />
          </div>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Usuarios activos</dt>
            <dd>{metrics?.membersActive ?? 0}</dd>
            <dt className="text-muted-foreground">Terceros registrados</dt>
            <dd>{metrics?.thirdParties ?? 0}</dd>
            <dt className="text-muted-foreground">Documentos</dt>
            <dd>{metrics?.documents ?? 0}</dd>
            <dt className="text-muted-foreground">Módulos de negocio</dt>
            <dd>{metrics?.enabledModules ?? 0}</dd>
            <dt className="text-muted-foreground">Última actividad</dt>
            <dd>{metrics?.lastActivityAt ? formatDateTime(metrics.lastActivityAt) : "—"}</dd>
          </dl>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Datos generales y límites</CardTitle>
            <CardDescription>
              Identificador único: <code className="text-xs">{organization.id}</code> · Espacio de
              trabajo: <code className="text-xs">/empresa/{organization.slug}</code> (no editable).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OrganizationAdminForm organization={organization} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Administrador principal</CardTitle>
            <CardDescription>
              {primaryAdmin
                ? `Actual: ${primaryAdmin.fullName ?? primaryAdmin.email}`
                : "Sin asignar. Debe ser Propietario o Administrador de la empresa."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PrimaryAdminForm
              organizationId={organization.id}
              currentUserId={organization.primary_admin_id}
              candidates={candidates}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Estado de la cuenta</CardTitle>
            <CardDescription>
              Una organización suspendida pierde el acceso de todos sus usuarios, sin eliminar sus
              registros.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OrganizationStatusForm organizationId={organization.id} status={organization.status} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Módulos contratados</CardTitle>
          <CardDescription>
            Active o desactive los módulos de esta organización. Desactivar un módulo no elimina sus
            datos: se conservan y vuelven a estar disponibles al reactivarlo.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {modules.map((m) => {
            const rulesContext = { catalog: modules, enabled: enabledKeys, allowInDevelopment };
            const blockers = m.enabled
              ? deactivationBlockers(m.key, rulesContext)
              : activationBlockers(m.key, rulesContext);
            return (
              <div key={m.key} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">
                    {m.name}{" "}
                    <span className="text-muted-foreground text-xs font-normal">v{m.version}</span>{" "}
                    <ModuleAvailabilityBadge availability={m.availability} />
                  </p>
                  <p className="text-muted-foreground text-sm">{m.description}</p>
                  {m.dependencies.length ? (
                    <p className="text-muted-foreground text-xs">
                      Depende de: {m.dependencies.map((d) => names.get(d) ?? d).join(", ")}
                    </p>
                  ) : null}
                  {blockers.length ? (
                    <p className="text-warning text-xs">{blockers.join(" ")}</p>
                  ) : null}
                </div>
                <ModuleToggle
                  organizationId={organization.id}
                  moduleKey={m.key}
                  enabled={m.enabled}
                  disabled={blockers.length > 0}
                />
              </div>
            );
          })}
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-navy-900 text-lg font-semibold">Usuarios</h2>
        <MembersTable data={members} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Actividad de administración</CardTitle>
          <CardDescription>Cambios de cuenta, usuarios, módulos y roles.</CardDescription>
        </CardHeader>
        <CardContent>
          {activity.length ? (
            <ul className="divide-y text-sm">
              {activity.map((a) => (
                <li key={a.id} className="flex justify-between gap-3 py-2">
                  <span>
                    <span className="text-navy-900 font-medium">
                      {describeAuditAction(a.action)}
                    </span>
                    <span className="text-muted-foreground"> · {a.actor}</span>
                  </span>
                  <time className="text-muted-foreground text-xs whitespace-nowrap">
                    {formatDateTime(a.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">Sin actividad registrada.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
