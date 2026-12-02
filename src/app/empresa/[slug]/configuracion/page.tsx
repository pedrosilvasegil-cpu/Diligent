import { notFound } from "next/navigation";
import { PageHeader } from "@/components/feedback/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { OrganizationProfileForm } from "@/modules/organizations/components/organization-profile-form";
import { OrganizationSettingsForm } from "@/modules/organizations/components/organization-settings-form";
import { getOrganizationSettings } from "@/modules/organizations/queries";

export const metadata = { title: "Configuración" };

export default async function OrganizationSettingsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "organization.manage");
  const settings = await getOrganizationSettings(ctx.organization.id);
  if (!settings) notFound();

  return (
    <>
      <PageHeader title="Configuración" description="Datos y preferencias de su organización." />
      <Card>
        <CardHeader>
          <CardTitle>Datos de la empresa</CardTitle>
        </CardHeader>
        <CardContent>
          <OrganizationProfileForm organization={ctx.organization} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Preferencias</CardTitle>
          <CardDescription>Zona horaria y color de marca de su organización.</CardDescription>
        </CardHeader>
        <CardContent>
          <OrganizationSettingsForm slug={slug} settings={settings} />
        </CardContent>
      </Card>
    </>
  );
}
