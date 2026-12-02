import { Download } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/feedback/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getOrgContext, requireModule, requirePermission } from "@/lib/auth/session";
import { importThirdParties } from "@/modules/third-parties/actions";
import { ImportForm } from "@/modules/third-parties/components/import-form";

export const metadata = { title: "Importar terceros" };

export default async function ImportThirdPartiesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "third_party_dd");
  requirePermission(ctx, "third_parties.create");
  return (
    <>
      <PageHeader
        title="Importación masiva"
        description="Cargue terceros desde Excel. Cada fila se valida con las mismas reglas del formulario."
        actions={
          <Button asChild variant="outline">
            <Link href={`/empresa/${slug}/terceros/plantilla`} prefetch={false}>
              <Download /> Descargar plantilla
            </Link>
          </Button>
        }
      />
      <Card>
        <CardHeader>
          <CardTitle>Archivo</CardTitle>
          <CardDescription>
            Se omiten las filas con errores y los duplicados (mismo documento y país dentro de la
            empresa o repetido en el archivo). Nada se guarda al validar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ImportForm action={importThirdParties.bind(null, slug)} />
        </CardContent>
      </Card>
    </>
  );
}
