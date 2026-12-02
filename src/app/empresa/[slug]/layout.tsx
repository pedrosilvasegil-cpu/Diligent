import { AppShell } from "@/components/layout/app-shell";
import { OrganizationSwitcher } from "@/components/layout/organization-switcher";
import { filterNavigation, organizationNavigation } from "@/config/navigation";
import { getCurrentProfile, getMyOrganizations, getOrgContext } from "@/lib/auth/session";
import { getOrganizationLogoUrl } from "@/modules/organizations/queries";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  return { title: { default: ctx.organization.name, template: `%s · ${ctx.organization.name}` } };
}

/**
 * Portal empresarial. getOrgContext responde 404 si el usuario no pertenece a
 * la organización (RLS no devuelve la fila), sin revelar que existe.
 */
export default async function OrganizationLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [ctx, profile, organizations] = await Promise.all([
    getOrgContext(slug),
    getCurrentProfile(),
    getMyOrganizations(),
  ]);
  const logoUrl = await getOrganizationLogoUrl(ctx.organization.logo_path);
  const navigation = filterNavigation(
    organizationNavigation(slug),
    (p) => ctx.permissions.has(p),
    ctx.enabledModules,
  );

  return (
    <AppShell
      context={ctx.organization.name}
      homeHref={`/empresa/${slug}`}
      navigation={navigation}
      user={{ name: profile?.full_name ?? null, email: profile?.email ?? "" }}
      logoUrl={logoUrl}
      headerSlot={
        organizations.length > 1 ? (
          <OrganizationSwitcher
            current={slug}
            organizations={organizations.map((m) => ({
              slug: m.organization.slug,
              name: m.organization.name,
              role: m.role.name,
            }))}
          />
        ) : null
      }
    >
      {children}
    </AppShell>
  );
}
