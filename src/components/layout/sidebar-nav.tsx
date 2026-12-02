"use client";

import {
  BarChart3,
  Building2,
  ClipboardList,
  FileText,
  Handshake,
  History,
  LayoutDashboard,
  Layers,
  Lock,
  UserRound,
  Activity,
  Settings,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavIcon, NavSection } from "@/config/navigation";
import { cn } from "@/lib/utils";

const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutDashboard,
  building: Building2,
  users: Users,
  shield: ShieldCheck,
  settings: Settings,
  history: History,
  handshake: Handshake,
  file: FileText,
  layers: Layers,
  user: UserRound,
  lock: Lock,
  activity: Activity,
  clipboard: ClipboardList,
  chart: BarChart3,
};

export function isActivePath(pathname: string, href: string, exact?: boolean): boolean {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({
  sections,
  onNavigate,
}: {
  sections: NavSection[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav
      className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4"
      aria-label="Navegación principal"
    >
      {sections.map((section, index) => (
        <div key={section.title ?? index} className="space-y-1">
          {section.title ? (
            <p className="text-sidebar-muted px-3 pb-1 text-[11px] font-semibold tracking-wider uppercase">
              {section.title}
            </p>
          ) : null}
          {section.items.map((item) => {
            const Icon = ICONS[item.icon];
            const active = isActivePath(pathname, item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_3px_0_0_var(--sidebar-primary)]"
                    : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-white",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {item.title}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
