import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/feedback/status-badge";
import { PageHeader } from "@/components/feedback/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/utils";
import { MembersTable } from "@/modules/members/components/members-table";
import { listMembers } from "@/modules/members/queries";
import { ModuleToggle } from "@/modules/organizations/components/module-toggle";
import { OrganizationStatusForm } from "@/modules/organizations/components/organization-status-form";
import { getOrganizationById, listOrganizationModules } from "@/modules/organizations/queries";

export default async function OrganizationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const organization = await getOrganizationById(id);
  if (!organization) notFound();
  const [modules, members] = await Promise.all([listOrganizationModules(id), listMembers(id)]);

  return (
    <>
      <PageHeader
        title={organization.name}
        description={`Identificador: ${organization.slug} · Creada ${formatDateTime(organization.created_at)}`}
        actions={<StatusBadge status={organization.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Datos generales</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
              <dt className="text-muted-foreground">Razón social</dt>
              <dd>{organization.legal_name ?? "—"}</dd>
              <dt className="text-muted-foreground">Identificación</dt>
              <dd>{organization.tax_id ?? "—"}</dd>
              <dt className="text-muted-foreground">País</dt>
              <dd>{organization.country ?? "—"}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Estado</CardTitle>
            <CardDescription>
              Una organización suspendida pierde el acceso de todos sus usuarios.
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
            Active o desactive los productos disponibles para esta organización.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {modules.map((m) => (
            <div key={m.key} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="font-medium">{m.name}</p>
                <p className="text-muted-foreground text-sm">{m.description}</p>
              </div>
              <ModuleToggle
                organizationId={organization.id}
                moduleKey={m.key}
                enabled={m.enabled}
                disabled={m.is_core}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-navy-900 text-lg font-semibold">Usuarios</h2>
        <MembersTable data={members} />
      </section>
    </>
  );
}
