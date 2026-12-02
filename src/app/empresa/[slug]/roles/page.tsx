import { Check, Minus } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/feedback/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getOrgContext, requirePermission } from "@/lib/auth/session";
import { listPermissionCatalog, listRoles } from "@/modules/members/queries";
import { RoleRowActions } from "@/modules/roles/components/role-row-actions";

export const metadata = { title: "Roles y permisos" };

export default async function RolesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  requirePermission(ctx, "roles.view");
  const [roles, permissions] = await Promise.all([
    listRoles(ctx.organization.id),
    listPermissionCatalog(),
  ]);
  const can = {
    create: ctx.permissions.has("roles.create"),
    edit: ctx.permissions.has("roles.edit"),
    delete: ctx.permissions.has("roles.delete"),
  };

  return (
    <>
      <PageHeader
        title="Roles y permisos"
        description="Matriz de acceso por módulo y acción. Los roles de sistema no se modifican: duplíquelos para crear uno propio."
        actions={
          can.create ? (
            <Button asChild>
              <Link href={`/empresa/${slug}/roles/nuevo`}>Nuevo rol</Link>
            </Button>
          ) : undefined
        }
      />
      <div className="bg-card overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="min-w-56">Permiso</TableHead>
              {roles.map((role) => (
                <TableHead key={role.id} className="text-center">
                  <span className="flex flex-col items-center gap-1 normal-case">
                    {role.name}
                    {role.is_system ? (
                      <Badge variant="secondary">Sistema</Badge>
                    ) : (
                      <Badge>Personalizado</Badge>
                    )}
                    <RoleRowActions
                      slug={slug}
                      roleId={role.id}
                      isSystem={role.is_system}
                      can={can}
                    />
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {permissions.map((permission) => (
              <TableRow key={permission.key}>
                <TableCell>
                  <p className="font-medium">{permission.description}</p>
                  <code className="text-muted-foreground text-xs">{permission.key}</code>
                </TableCell>
                {roles.map((role) => (
                  <TableCell key={role.id} className="text-center">
                    {role.permissions.includes(permission.key) ? (
                      <Check className="text-success mx-auto size-4" aria-label="Permitido" />
                    ) : (
                      <Minus
                        className="text-muted-foreground/50 mx-auto size-4"
                        aria-label="No permitido"
                      />
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
