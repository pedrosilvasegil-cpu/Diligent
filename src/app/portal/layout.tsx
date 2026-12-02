import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { portalNavigation } from "@/config/navigation";
import { requireAccess } from "@/lib/auth/access";
import { getCurrentProfile } from "@/lib/auth/session";

export const metadata = {
  title: { default: "Portal de terceros", template: "%s · Portal de terceros" },
};

/** Portal externo: acceso para el personal de los terceros evaluados. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAccess();
  const profile = await getCurrentProfile();
  return (
    <AppShell
      context="Portal de terceros"
      homeHref="/portal"
      navigation={portalNavigation}
      user={{ name: profile?.full_name ?? null, email: user.email ?? "" }}
      badge={<Badge variant="secondary">Externo</Badge>}
    >
      {children}
    </AppShell>
  );
}
