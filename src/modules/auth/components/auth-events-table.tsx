"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import { describeAuthEvent } from "../labels";

export interface AuthEventRow {
  id: number;
  type: string;
  success: boolean;
  ip: string | null;
  createdAt: string;
  /** Solo en la vista global del superadministrador. */
  account?: string;
}

export function AuthEventsTable({
  data,
  showAccount = false,
}: {
  data: AuthEventRow[];
  showAccount?: boolean;
}) {
  const columns = useMemo<ColumnDef<AuthEventRow>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: "Fecha",
        cell: ({ getValue }) => (
          <span className="whitespace-nowrap">{formatDateTime(getValue<string>())}</span>
        ),
      },
      ...(showAccount
        ? [{ accessorKey: "account", header: "Cuenta" } satisfies ColumnDef<AuthEventRow>]
        : []),
      {
        accessorKey: "type",
        header: "Evento",
        cell: ({ getValue }) => describeAuthEvent(getValue<string>()),
      },
      {
        accessorKey: "success",
        header: "Resultado",
        cell: ({ getValue }) =>
          getValue<boolean>() ? (
            <Badge variant="success">Correcto</Badge>
          ) : (
            <Badge variant="destructive">Fallido</Badge>
          ),
      },
      {
        accessorKey: "ip",
        header: "IP",
        cell: ({ getValue }) => (
          <code className="text-muted-foreground text-xs">{getValue<string | null>() ?? "—"}</code>
        ),
      },
    ],
    [showAccount],
  );
  return (
    <DataTable
      columns={columns}
      data={data}
      pageSize={10}
      searchPlaceholder="Buscar evento…"
      emptyMessage="Sin eventos registrados."
    />
  );
}
