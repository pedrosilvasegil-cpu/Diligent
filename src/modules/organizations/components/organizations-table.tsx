"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { DataTable, type TableFilter } from "@/components/data-table/data-table";
import { StatusBadge } from "@/components/feedback/status-badge";
import { formatBytes, formatDate } from "@/lib/utils";
import type { OrganizationListItem } from "../queries";

function usage(used: string, limit: string | null, over: boolean) {
  return (
    <span className={over ? "text-destructive font-medium" : undefined}>
      {used}
      <span className="text-muted-foreground">{limit ? ` / ${limit}` : ""}</span>
    </span>
  );
}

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
    filterFn: "equalsString",
    cell: ({ getValue }) => getValue<string | null>() ?? "—",
  },
  {
    accessorKey: "primaryAdmin",
    header: "Administrador principal",
    cell: ({ getValue }) => getValue<string | null>() ?? "—",
  },
  {
    id: "users",
    header: "Usuarios",
    accessorFn: (o) => o.metrics.membersTotal,
    cell: ({ row: { original: o } }) =>
      usage(
        String(o.metrics.membersTotal),
        o.max_users ? String(o.max_users) : null,
        o.max_users !== null && o.metrics.membersTotal >= o.max_users,
      ),
  },
  {
    id: "storage",
    header: "Almacenamiento",
    accessorFn: (o) => o.metrics.storageBytes,
    cell: ({ row: { original: o } }) =>
      usage(
        formatBytes(o.metrics.storageBytes),
        o.max_storage_mb ? formatBytes(o.max_storage_mb * 1048576) : null,
        o.max_storage_mb !== null && o.metrics.storageBytes >= o.max_storage_mb * 1048576,
      ),
  },
  {
    id: "modules",
    header: "Módulos",
    accessorFn: (o) => o.metrics.enabledModules,
  },
  {
    id: "activity",
    header: "Última actividad",
    accessorFn: (o) => o.metrics.lastActivityAt ?? "",
    cell: ({ row }) =>
      row.original.metrics.lastActivityAt ? formatDate(row.original.metrics.lastActivityAt) : "—",
  },
  {
    accessorKey: "status",
    header: "Estado",
    filterFn: "equalsString",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
  {
    accessorKey: "created_at",
    header: "Creada",
    cell: ({ getValue }) => formatDate(getValue<string>()),
  },
];

export function OrganizationsTable({ data }: { data: OrganizationListItem[] }) {
  const countries = [...new Set(data.map((o) => o.country).filter((c): c is string => !!c))].sort();
  const filters: TableFilter[] = [
    {
      columnId: "status",
      label: "Estado",
      options: [
        { value: "active", label: "Activas" },
        { value: "suspended", label: "Suspendidas" },
      ],
    },
    ...(countries.length > 1
      ? [
          {
            columnId: "country",
            label: "País",
            options: countries.map((c) => ({ value: c, label: c })),
          },
        ]
      : []),
  ];
  return (
    <DataTable
      columns={columns}
      data={data}
      filters={filters}
      searchPlaceholder="Buscar por nombre, identificador o administrador…"
      emptyMessage="Aún no hay organizaciones. Cree la primera con el botón «Nueva organización»."
    />
  );
}
