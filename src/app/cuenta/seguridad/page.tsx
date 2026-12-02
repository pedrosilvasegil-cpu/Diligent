import { TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/feedback/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAccessState } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import { AuthEventsTable } from "@/modules/auth/components/auth-events-table";
import { ChangePasswordForm } from "@/modules/auth/components/change-password-form";
import { MfaPanel } from "@/modules/auth/components/mfa-panel";
import { SessionsPanel } from "@/modules/auth/components/sessions-panel";
import { listMyAuthEvents } from "@/modules/auth/queries";

export const metadata = { title: "Seguridad" };

export default async function AccountSecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ mfa?: string }>;
}) {
  const { mfa } = await searchParams;
  const user = await requireUser();
  const supabase = await createClient();
  const [state, { data: factors }, events] = await Promise.all([
    getAccessState(),
    supabase.auth.mfa.listFactors(),
    listMyAuthEvents(user.id),
  ]);

  return (
    <>
      <PageHeader
        title="Seguridad"
        description="Contraseña, autenticación en dos pasos, sesiones y actividad de su cuenta."
      />

      {(mfa === "obligatorio" || (state.mfaRequired && !state.hasMfa)) && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Debe activar la autenticación en dos pasos</AlertTitle>
          <AlertDescription>
            Su rol u organización exigen MFA. Actívela para continuar usando la plataforma.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Autenticación en dos pasos (MFA)</CardTitle>
          <CardDescription>
            Un código temporal adicional protege su cuenta aunque su contraseña se filtre.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MfaPanel
            required={state.mfaRequired}
            factors={(factors?.totp ?? []).map((f) => ({
              id: f.id,
              name: f.friendly_name ?? "Aplicación de autenticación",
              createdAt: f.created_at,
            }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cambiar contraseña</CardTitle>
          <CardDescription>
            Al cambiarla se cerrarán las sesiones de sus otros dispositivos.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sesiones</CardTitle>
        </CardHeader>
        <CardContent>
          <SessionsPanel />
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-navy-900 text-lg font-semibold">Actividad reciente</h2>
        <AuthEventsTable
          data={events.map((e) => ({
            id: e.id,
            type: e.event_type,
            success: e.success,
            ip: e.ip,
            createdAt: e.created_at,
          }))}
        />
      </section>
    </>
  );
}
