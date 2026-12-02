"use client";

import { Building2, Check, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface SwitcherOrganization {
  slug: string;
  name: string;
  role: string;
}

/**
 * Selector de empresa para usuarios con acceso a varias. Solo navega a /empresa/[slug]:
 * la pertenencia la vuelve a verificar el servidor (y RLS) en cada petición.
 */
export function OrganizationSwitcher({
  current,
  organizations,
}: {
  current: string;
  organizations: SwitcherOrganization[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" aria-label="Cambiar de empresa">
          <Building2 />
          <span className="hidden sm:inline">Cambiar empresa</span>
          <ChevronsUpDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>Sus empresas</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {organizations.map((org) => (
          <DropdownMenuItem key={org.slug} asChild>
            <Link href={`/empresa/${org.slug}`} className="flex items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="block truncate font-medium">{org.name}</span>
                <span className="text-muted-foreground block truncate text-xs">{org.role}</span>
              </span>
              {org.slug === current ? <Check className="text-primary size-4" /> : null}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
