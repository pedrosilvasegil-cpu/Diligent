"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import type { AuditLogItem } from "../queries";
import { describeAuditAction } from "../labels";

export function AuditTable({
  data,
  showOrganization = false,
}: {
  data: AuditLogItem[];
  showOrganization?: boolean;
}) {
  const columns = useMemo<ColumnDef<AuditLogItem>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: "Fecha",
        cell: ({ getValue }) => (
          <span className="whitespace-nowrap">{formatDateTime(getValue<string>())}</span>
        ),
      },
      ...(showOrganization
        ? [
            {
              accessorKey: "organizationName",
              header: "Organización",
              cell: ({ getValue }) => getValue<string | null>() ?? "—",
            } satisfies ColumnDef<AuditLogItem>,
          ]
        : []),
      { accessorKey: "actor", header: "Usuario" },
      {
        accessorKey: "action",
        header: "Evento",
        cell: ({ getValue }) => (
          <Badge variant="secondary">{describeAuditAction(getValue<string>())}</Badge>
        ),
      },
      {
        accessorKey: "entityId",
        header: "Registro",
        cell: ({ getValue }) => (
          <code className="text-muted-foreground text-xs">
            {getValue<string | null>()?.slice(0, 8) ?? "—"}
          </code>
        ),
      },
    ],
    [showOrganization],
  );
  return (
    <DataTable
      columns={columns}
      data={data}
      pageSize={20}
      searchPlaceholder="Buscar evento o usuario…"
      emptyMessage="Sin eventos registrados."
    />
  );
}
