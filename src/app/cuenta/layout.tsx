import { AppShell } from "@/components/layout/app-shell";
import { accountNavigation } from "@/config/navigation";
import { requireAccess } from "@/lib/auth/access";
import { getCurrentProfile } from "@/lib/auth/session";

export const metadata = { title: { default: "Mi cuenta", template: "%s · Mi cuenta" } };

/** Disponible para cualquier usuario activo, incluso si aún debe activar MFA. */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAccess({ allowMfaEnrollment: true });
  const profile = await getCurrentProfile();
  return (
    <AppShell
      context="Mi cuenta"
      homeHref="/inicio"
      navigation={accountNavigation}
      user={{ name: profile?.full_name ?? null, email: user.email ?? "" }}
    >
      {children}
    </AppShell>
  );
}
