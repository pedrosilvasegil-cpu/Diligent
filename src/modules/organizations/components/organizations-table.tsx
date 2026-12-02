"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { DataTable } from "@/components/data-table/data-table";
import { StatusBadge } from "@/components/feedback/status-badge";
import { formatDate } from "@/lib/utils";
import type { OrganizationListItem } from "../queries";

const columns: ColumnDef<OrganizationListItem>[] = [
  {
    accessorKey: "name",
    header: "Organización",
    cell: ({ row }) => (
      <Link
        href={`/admin/organizaciones/${row.original.id}`}
        className="text-primary font-medium hover:underline"
      >
        {row.original.name}
      </Link>
    ),
  },
  {
    accessorKey: "slug",
    header: "Identificador",
    cell: ({ getValue }) => <code className="text-xs">{getValue<string>()}</code>,
  },
  {
    accessorKey: "country",
    header: "País",
    cell: ({ getValue }) => getValue<string | null>() ?? "—",
  },
  { accessorKey: "memberCount", header: "Usuarios" },
  {
    accessorKey: "status",
    header: "Estado",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "created_at",
    header: "Creada",
    cell: ({ getValue }) => formatDate(getValue<string>()),
  },
];

export function OrganizationsTable({ data }: { data: OrganizationListItem[] }) {
  return (
    <DataTable
      columns={columns}
      data={data}
      searchPlaceholder="Buscar organización…"
      emptyMessage="Aún no hay organizaciones. Cree la primera con el botón «Nueva organización»."
    />
  );
}
