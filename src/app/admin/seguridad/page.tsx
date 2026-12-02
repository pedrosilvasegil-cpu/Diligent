import { PageHeader } from "@/components/feedback/page-header";
import { AuthEventsTable } from "@/modules/auth/components/auth-events-table";
import { listAuthEvents } from "@/modules/auth/queries";

export const metadata = { title: "Eventos de acceso" };

export default async function AdminSecurityEventsPage() {
  const events = await listAuthEvents(500);
  return (
    <>
      <PageHeader
        title="Eventos de acceso"
        description="Inicios de sesión, intentos fallidos, bloqueos, MFA y cambios de estado (últimos 500)."
      />
      <AuthEventsTable data={events} showAccount />
    </>
  );
}
