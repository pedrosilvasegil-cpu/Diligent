import { Plus } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/feedback/page-header";
import { Button } from "@/components/ui/button";
import { OrganizationsTable } from "@/modules/organizations/components/organizations-table";
import { listOrganizations } from "@/modules/organizations/queries";

export const metadata = { title: "Organizaciones" };

export default async function OrganizationsPage() {
  const organizations = await listOrganizations();
  return (
    <>
      <PageHeader
        title="Organizaciones"
        description="Empresas clientes de la plataforma. Cada una opera de forma aislada."
        actions={
          <Button asChild>
            <Link href="/admin/organizaciones/nueva">
              <Plus /> Nueva organización
            </Link>
          </Button>
        }
      />
      <OrganizationsTable data={organizations} />
    </>
  );
}
