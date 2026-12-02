import { PageHeader } from "@/components/feedback/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { CreateOrganizationForm } from "@/modules/organizations/components/create-organization-form";

export const metadata = { title: "Nueva organización" };

export default function NewOrganizationPage() {
  return (
    <>
      <PageHeader
        title="Nueva organización"
        description="Se crean automáticamente su configuración, los roles de sistema y el módulo núcleo."
      />
      <Card className="max-w-3xl">
        <CardContent>
          <CreateOrganizationForm />
        </CardContent>
      </Card>
    </>
  );
}
