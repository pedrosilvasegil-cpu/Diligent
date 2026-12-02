import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/feedback/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { CreateThirdPartyForm } from "@/modules/third-parties/components/create-third-party-form";
import { ThirdPartiesTable } from "@/modules/third-parties/components/third-parties-table";
import { listThirdParties } from "@/modules/third-parties/queries";

export const metadata = { title: "Terceros" };

export default async function ThirdPartiesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "third_parties.view");
  if (!ctx.enabledModules.includes("third_party_dd")) notFound();
  const thirdParties = await listThirdParties(ctx.organization.id);

  return (
    <>
      <PageHeader
        title="Terceros"
        description="Proveedores, clientes y aliados sujetos a debida diligencia."
        actions={
          ctx.permissions.has("third_parties.export") ? (
            <Button asChild variant="outline">
              <Link href={`/empresa/${slug}/terceros/exportar`} prefetch={false}>
                Exportar CSV
              </Link>
            </Button>
          ) : undefined
        }
      />
      {ctx.permissions.has("third_parties.create") ? (
        <Card>
          <CardHeader>
            <CardTitle>Registrar tercero</CardTitle>
            <CardDescription>
              El flujo completo (cuestionarios, evaluación de riesgo y aprobación) se incorpora en
              la siguiente etapa del roadmap.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateThirdPartyForm slug={slug} />
          </CardContent>
        </Card>
      ) : null}
      <ThirdPartiesTable data={thirdParties} />
    </>
  );
}
