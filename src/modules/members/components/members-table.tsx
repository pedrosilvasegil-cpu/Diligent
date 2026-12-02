"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { StatusBadge } from "@/components/feedback/status-badge";
import { formatDate } from "@/lib/utils";
import type { MemberListItem } from "../queries";
import { MemberRowActions, type RoleOption } from "./member-row-actions";

interface MembersTableProps {
  data: MemberListItem[];
  /** Si se indica, se muestran acciones de gestión (requiere members.admin). */
  /** Slug de la empresa: habilita el enlace a la ficha del usuario. */
  detailSlug?: string;
  manage?: { slug: string; roles: RoleOption[]; currentUserId: string };
  toolbar?: React.ReactNode;
}

export function MembersTable({ data, manage, toolbar, detailSlug }: MembersTableProps) {
  const columns = useMemo<ColumnDef<MemberListItem>[]>(() => {
    const base: ColumnDef<MemberListItem>[] = [
      {
        id: "user",
        // Valor combinado para que la búsqueda global encuentre nombre y correo.
        accessorFn: (m) => `${m.fullName ?? ""} ${m.email}`.trim(),
        header: "Usuario",
        cell: ({ row }) => (
          <div className="min-w-0">
            {detailSlug ? (
              <Link
                href={`/empresa/${detailSlug}/usuarios/${row.original.id}`}
                className="text-primary truncate font-medium hover:underline"
              >
                {row.original.fullName ?? "Sin nombre"}
              </Link>
            ) : (
              <p className="truncate font-medium">{row.original.fullName ?? "Sin nombre"}</p>
            )}
            <p className="text-muted-foreground truncate text-xs">{row.original.email}</p>
          </div>
        ),
      },
      { accessorKey: "roleName", header: "Rol" },
      {
        id: "units",
        accessorFn: (m) => m.units.join(", "),
        header: "Unidades de negocio",
        cell: ({ row }) =>
          row.original.units.length ? (
            row.original.units.join(", ")
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        accessorKey: "status",
        header: "Estado",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: "createdAt",
        header: "Desde",
        cell: ({ getValue }) => formatDate(getValue<string>()),
      },
    ];
    if (manage) {
      base.push({
        id: "actions",
        header: "Acciones",
        enableSorting: false,
        cell: ({ row }) =>
          row.original.userId === manage.currentUserId ? (
            <span className="text-muted-foreground text-xs">Usted</span>
          ) : (
            <MemberRowActions slug={manage.slug} member={row.original} roles={manage.roles} />
          ),
      });
    }
    return base;
  }, [manage, detailSlug]);

  return (
    <DataTable
      columns={columns}
      data={data}
      searchPlaceholder="Buscar usuario…"
      emptyMessage="No hay usuarios en esta organización."
      toolbar={toolbar}
    />
  );
}
