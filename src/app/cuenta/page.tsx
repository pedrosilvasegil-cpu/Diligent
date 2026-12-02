import { PageHeader } from "@/components/feedback/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentProfile } from "@/lib/auth/session";
import { requireUser } from "@/lib/auth/user";
import { EmailChangeForm } from "@/modules/auth/components/email-change-form";
import { ProfileForm } from "@/modules/auth/components/profile-form";

export const metadata = { title: "Perfil" };

export default async function AccountProfilePage() {
  const user = await requireUser();
  const profile = await getCurrentProfile();
  return (
    <>
      <PageHeader title="Mi perfil" description="Sus datos personales en la plataforma." />
      <Card>
        <CardHeader>
          <CardTitle>Datos personales</CardTitle>
        </CardHeader>
        <CardContent>
          <ProfileForm fullName={profile?.full_name ?? null} email={user.email ?? ""} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Cambiar correo electrónico</CardTitle>
          <CardDescription>
            Por seguridad, debe confirmar el cambio desde el correo actual y desde el nuevo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EmailChangeForm />
        </CardContent>
      </Card>
    </>
  );
}
