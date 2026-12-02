"use client";

import { Menu } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { NavSection } from "@/config/navigation";
import { Brand } from "./brand";
import { SidebarNav } from "./sidebar-nav";
import { UserMenu } from "./user-menu";

interface AppShellProps {
  /** Nombre del entorno: "Superadministrador", nombre de la empresa, "Portal de terceros". */
  context: string;
  homeHref: string;
  navigation: NavSection[];
  user: { name: string | null; email: string };
  badge?: React.ReactNode;
  /** Logo de la empresa para el menú lateral. */
  logoUrl?: string | null;
  /** Controles junto al nombre del contexto (p. ej. selector de organización). */
  headerSlot?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Estructura común de los tres entornos: menú lateral fijo en escritorio,
 * menú deslizable en móvil y barra superior con el usuario.
 */
export function AppShell({
  context,
  homeHref,
  navigation,
  user,
  badge,
  logoUrl,
  headerSlot,
  children,
}: AppShellProps) {
  const [open, setOpen] = useState(false);

  const sidebar = (onNavigate?: () => void) => (
    <div className="bg-sidebar flex h-full flex-col">
      <div className="border-sidebar-border flex h-16 items-center border-b px-5">
        <Brand href={homeHref} subtitle={context} logoUrl={logoUrl} />
      </div>
      <SidebarNav sections={navigation} onNavigate={onNavigate} />
      <div className="border-sidebar-border text-sidebar-muted border-t px-5 py-3 text-[11px]">
        © {new Date().getFullYear()} Diligent
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh lg:block">{sidebar()}</aside>

      <div className="flex min-w-0 flex-col">
        <header className="bg-card/95 sticky top-0 z-30 flex h-16 items-center gap-3 border-b px-4 backdrop-blur sm:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Abrir menú">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="left"
              className="text-sidebar-foreground border-0 p-0 [&>button]:text-white"
            >
              <SheetTitle className="sr-only">Menú</SheetTitle>
              {sidebar(() => setOpen(false))}
            </SheetContent>
          </Sheet>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="text-navy-900 truncate text-sm font-semibold">{context}</span>
            {badge}
            {headerSlot}
          </div>
          <UserMenu name={user.name} email={user.email} />
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
