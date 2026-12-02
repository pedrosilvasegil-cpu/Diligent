import { notFound } from "next/navigation";
import { PageHeader } from "@/components/feedback/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { OrganizationLogoForm } from "@/modules/organizations/components/organization-logo-form";
import { OrganizationProfileForm } from "@/modules/organizations/components/organization-profile-form";
import { OrganizationSettingsForm } from "@/modules/organizations/components/organization-settings-form";
import { getOrganizationLogoUrl, getOrganizationSettings } from "@/modules/organizations/queries";

export const metadata = { title: "Configuración" };

export default async function OrganizationSettingsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "organization.view");
  const canEdit = ctx.permissions.has("organization.edit");
  const [settings, logoUrl] = await Promise.all([
    getOrganizationSettings(ctx.organization.id),
    getOrganizationLogoUrl(ctx.organization.logo_path),
  ]);
  if (!settings) notFound();
  const timezones = Intl.supportedValuesOf("timeZone");
  if (!timezones.includes("UTC")) timezones.push("UTC");

  return (
    <>
      <PageHeader
        title="Configuración"
        description={
          canEdit
            ? "Datos y preferencias de su organización."
            : "Datos y preferencias de su organización (solo lectura)."
        }
      />
      <fieldset disabled={!canEdit} className="min-w-0 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Logo</CardTitle>
            <CardDescription>Se muestra en el menú del portal de su empresa.</CardDescription>
          </CardHeader>
          <CardContent>
            <OrganizationLogoForm slug={slug} logoUrl={logoUrl} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Datos de la empresa</CardTitle>
            <CardDescription>
              Razón social, nombre comercial y documento tributario.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OrganizationProfileForm organization={ctx.organization} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Preferencias generales</CardTitle>
            <CardDescription>
              Zona horaria, formatos, moneda, color de marca y seguridad.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OrganizationSettingsForm slug={slug} settings={settings} timezones={timezones} />
          </CardContent>
        </Card>
      </fieldset>
    </>
  );
}
