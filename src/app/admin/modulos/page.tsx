import { PageHeader } from "@/components/feedback/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { ModuleAvailabilityBadge } from "@/modules/organizations/components/module-availability-badge";
import { listModuleCatalog } from "@/modules/organizations/queries";

export const metadata = { title: "Módulos" };

export default async function ModuleCatalogPage() {
  await requirePlatformAdmin();
  const { modules, allowInDevelopment } = await listModuleCatalog();
  const names = new Map(modules.map((m) => [m.key, m.name]));
  return (
    <>
      <PageHeader
        title="Catálogo de módulos"
        description="Módulos de la plataforma. La activación se hace por empresa, desde el detalle de cada organización."
      />
      {allowInDevelopment ? (
        <Alert variant="destructive">
          <AlertTitle>Entorno de desarrollo</AlertTitle>
          <AlertDescription>
            Este entorno permite activar módulos en desarrollo. En producción debe estar desactivado
            (<code>platform_settings.allow_in_development_modules</code>).
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="bg-card overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Módulo</TableHead>
              <TableHead>Versión</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Ruta</TableHead>
              <TableHead>Dependencias</TableHead>
              <TableHead>Permisos</TableHead>
              <TableHead className="text-right">Empresas</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {modules.map((m) => (
              <TableRow key={m.key}>
                <TableCell>
                  <p className="font-medium">{m.name}</p>
                  <p className="text-muted-foreground text-xs">
                    <code>{m.key}</code> · {m.description}
                  </p>
                </TableCell>
                <TableCell>v{m.version}</TableCell>
                <TableCell>
                  <ModuleAvailabilityBadge availability={m.availability} />
                  {m.is_core ? (
                    <span className="text-muted-foreground ml-1 text-xs">núcleo</span>
                  ) : null}
                </TableCell>
                <TableCell>{m.route ? <code>/{m.route}</code> : "—"}</TableCell>
                <TableCell>
                  {m.dependencies.length
                    ? m.dependencies.map((d) => names.get(d) ?? d).join(", ")
                    : "—"}
                </TableCell>
                <TableCell>
                  {m.permissions.length ? `${m.permissions.length} permisos` : "—"}
                </TableCell>
                <TableCell className="text-right">
                  {m.is_core ? "Todas" : m.organizations}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
