import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { adminNavigation } from "@/config/navigation";
import { getCurrentProfile, requirePlatformAdmin } from "@/lib/auth/session";

export const metadata = {
  title: { default: "Superadministrador", template: "%s · Superadministrador" },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePlatformAdmin();
  const profile = await getCurrentProfile();
  return (
    <AppShell
      context="Superadministrador"
      homeHref="/admin"
      navigation={adminNavigation}
      user={{ name: profile?.full_name ?? null, email: user.email ?? "" }}
      badge={<Badge variant="navy">Plataforma</Badge>}
    >
      {children}
    </AppShell>
  );
}
