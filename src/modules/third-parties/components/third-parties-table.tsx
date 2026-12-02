"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table/data-table";
import { StatusBadge } from "@/components/feedback/status-badge";
import { formatDate } from "@/lib/utils";
import type { ThirdPartyListItem } from "../queries";

const columns: ColumnDef<ThirdPartyListItem>[] = [
  {
    accessorKey: "name",
    header: "Tercero",
    cell: ({ getValue }) => <span className="font-medium">{getValue<string>()}</span>,
  },
  {
    accessorKey: "tax_id",
    header: "Identificación",
    cell: ({ getValue }) => getValue<string | null>() ?? "—",
  },
  {
    accessorKey: "category",
    header: "Categoría",
    cell: ({ getValue }) => getValue<string | null>() ?? "—",
  },
  {
    accessorKey: "country",
    header: "País",
    cell: ({ getValue }) => getValue<string | null>() ?? "—",
  },
  {
    accessorKey: "status",
    header: "Estado",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "risk_level",
    header: "Riesgo",
    cell: ({ row }) => <StatusBadge status={row.original.risk_level} />,
  },
  {
    accessorKey: "created_at",
    header: "Registrado",
    cell: ({ getValue }) => formatDate(getValue<string>()),
  },
];

export function ThirdPartiesTable({ data }: { data: ThirdPartyListItem[] }) {
  return (
    <DataTable
      columns={columns}
      data={data}
      searchPlaceholder="Buscar tercero…"
      emptyMessage="Aún no hay terceros registrados."
    />
  );
}
