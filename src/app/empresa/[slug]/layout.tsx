import { AppShell } from "@/components/layout/app-shell";
import { filterNavigation, organizationNavigation } from "@/config/navigation";
import { getCurrentProfile, getOrgContext } from "@/lib/auth/session";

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
  const [ctx, profile] = await Promise.all([getOrgContext(slug), getCurrentProfile()]);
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
    >
      {children}
    </AppShell>
  );
}
