import { PageHeader } from "@/components/feedback/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getOrgContext, requireModule, requirePermission } from "@/lib/auth/session";
import { createThirdPartyType, setThirdPartyTypeActive } from "@/modules/third-parties/actions";
import { ActionButton, TypeForm } from "@/modules/third-parties/components/detail-forms";
import { getThirdPartyLookups } from "@/modules/third-parties/queries";

export const metadata = { title: "Tipos de tercero" };

export default async function ThirdPartyTypesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requireModule(ctx, "third_party_dd");
  requirePermission(ctx, "third_parties.admin");
  const { types } = await getThirdPartyLookups(ctx.organization.id);
  return (
    <>
      <PageHeader
        title="Tipos de tercero"
        description="Los tipos de sistema no se eliminan; puede desactivarlos. Cree los tipos propios que necesite."
      />
      <Card>
        <CardHeader>
          <CardTitle>Nuevo tipo</CardTitle>
          <CardDescription>Por ejemplo: distribuidor, agente aduanero, consultor.</CardDescription>
        </CardHeader>
        <CardContent>
          <TypeForm action={createThirdPartyType.bind(null, slug)} />
        </CardContent>
      </Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tipo</TableHead>
            <TableHead>Origen</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead className="text-right">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {types.map((t) => (
            <TableRow key={t.id}>
              <TableCell className="font-medium">
                {t.name}
                {t.description ? (
                  <div className="text-muted-foreground text-xs">{t.description}</div>
                ) : null}
              </TableCell>
              <TableCell>{t.isSystem ? "Sistema" : "Propio"}</TableCell>
              <TableCell>
                <Badge variant={t.isActive ? "success" : "secondary"}>
                  {t.isActive ? "Activo" : "Inactivo"}
                </Badge>
              </TableCell>
              <TableCell className="text-right">
                <ActionButton
                  action={setThirdPartyTypeActive.bind(null, slug, t.id, !t.isActive)}
                  label={t.isActive ? "Desactivar" : "Activar"}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}
