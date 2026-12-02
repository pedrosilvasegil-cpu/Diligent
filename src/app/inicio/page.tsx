import { Building2, ChevronRight, Handshake, ShieldCheck, UserX } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/feedback/empty-state";
import { Brand } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireAccess } from "@/lib/auth/access";
import { getMyOrganizations, getMyThirdParties, isPlatformAdmin } from "@/lib/auth/session";
import { signOut } from "@/modules/auth/actions";

export const metadata = { title: "Seleccionar espacio" };

interface Workspace {
  href: string;
  title: string;
  subtitle: string;
  icon: typeof Building2;
}

/**
 * Punto de entrada tras iniciar sesión: resuelve a qué entorno puede acceder
 * el usuario (superadministrador, empresas, portal de terceros). Si solo hay
 * uno, redirige directamente.
 */
export default async function WorkspaceSelectorPage() {
  const { user } = await requireAccess();
  const [admin, organizations, thirdParties] = await Promise.all([
    isPlatformAdmin(),
    getMyOrganizations(),
    getMyThirdParties(),
  ]);

  const workspaces: Workspace[] = [
    ...(admin
      ? [
          {
            href: "/admin",
            title: "Panel de superadministrador",
            subtitle: "Gestión de la plataforma",
            icon: ShieldCheck,
          },
        ]
      : []),
    ...organizations.map((m) => ({
      href: `/empresa/${m.organization.slug}`,
      title: m.organization.name,
      subtitle: `Portal empresarial · ${m.role.name}`,
      icon: Building2,
    })),
    ...(thirdParties.length
      ? [
          {
            href: "/portal",
            title: "Portal de terceros",
            subtitle: `${thirdParties.length} solicitud(es)`,
            icon: Handshake,
          },
        ]
      : []),
  ];

  if (workspaces.length === 1 && workspaces[0]) redirect(workspaces[0].href);

  return (
    <div className="bg-navy-900 flex min-h-dvh flex-col items-center px-4 py-12">
      <Brand href="/inicio" className="mb-8" />
      <Card className="w-full max-w-lg gap-0 p-0">
        <div className="border-b px-5 py-4">
          <h1 className="text-navy-900 font-semibold">Seleccione un espacio de trabajo</h1>
          <p className="text-muted-foreground text-sm">{user.email}</p>
        </div>
        {workspaces.length ? (
          <ul className="divide-y">
            {workspaces.map((w) => (
              <li key={w.href}>
                <Link
                  href={w.href}
                  className="hover:bg-accent/50 flex items-center gap-3 px-5 py-4 transition-colors"
                >
                  <span className="bg-accent text-primary flex size-10 items-center justify-center rounded-lg">
                    <w.icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="text-navy-900 block truncate font-medium">{w.title}</span>
                    <span className="text-muted-foreground block truncate text-sm">
                      {w.subtitle}
                    </span>
                  </span>
                  <ChevronRight className="text-muted-foreground size-4" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={UserX}
            className="m-5 border-0"
            title="Su cuenta no tiene accesos asignados"
            description="Solicite al administrador de su organización que le asigne un rol, o verifique que su organización esté activa."
          />
        )}
        <form action={signOut} className="border-t px-5 py-3 text-right">
          <Button variant="ghost" size="sm" type="submit">
            Cerrar sesión
          </Button>
        </form>
      </Card>
    </div>
  );
}
