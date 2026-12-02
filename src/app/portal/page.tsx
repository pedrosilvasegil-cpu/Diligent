import { Inbox } from "lucide-react";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/feedback/page-header";
import { StatusBadge } from "@/components/feedback/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/utils";
import { listPortalThirdParties } from "@/modules/third-parties/queries";

export const metadata = { title: "Mis solicitudes" };

export default async function PortalHomePage() {
  const user = await requireUser();
  const thirdParties = await listPortalThirdParties(user.id);

  return (
    <>
      <PageHeader
        title="Mis solicitudes de debida diligencia"
        description="Empresas que solicitan información y documentos a su organización."
      />
      {thirdParties.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No tiene solicitudes asignadas"
          description="Cuando una empresa cliente lo vincule como contacto de un tercero, verá aquí sus solicitudes."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {thirdParties.map((tp) => (
            <Card key={tp.id}>
              <CardHeader className="flex-row items-start justify-between">
                <CardTitle>{tp.name}</CardTitle>
                <StatusBadge status={tp.status} />
              </CardHeader>
              <CardContent className="text-muted-foreground text-sm">
                <p>Registrado el {formatDate(tp.createdAt)}</p>
                <p>{tp.documentCount} documento(s) cargado(s)</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
