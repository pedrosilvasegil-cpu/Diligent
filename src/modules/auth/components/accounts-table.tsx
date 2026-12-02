"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useActionState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { StatusBadge } from "@/components/feedback/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { idleState, type FormState } from "@/lib/action-result";
import { formatDate } from "@/lib/utils";
import { resetUserMfa, setAccountStatus } from "../admin-actions";
import type { AccountItem } from "../queries";

function useResultToast(state: FormState) {
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message ?? "Cambios guardados.");
    else toast.error(state.error);
  }, [state]);
}

function AccountActions({
  account,
  currentUserId,
}: {
  account: AccountItem;
  currentUserId: string;
}) {
  const [statusState, statusAction, statusPending] = useActionState(setAccountStatus, idleState);
  const [mfaState, mfaAction, mfaPending] = useActionState(resetUserMfa, idleState);
  useResultToast(statusState);
  useResultToast(mfaState);

  if (account.id === currentUserId)
    return <span className="text-muted-foreground text-xs">Usted</span>;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={statusAction} className="flex items-center gap-2">
        <input type="hidden" name="userId" value={account.id} />
        <NativeSelect
          name="status"
          defaultValue={account.status === "invited" ? "blocked" : account.status}
          aria-label={`Estado de ${account.email}`}
          className="h-8 w-32 text-xs"
        >
          {account.status !== "invited" ? <option value="active">Activo</option> : null}
          <option value="blocked">Bloqueado</option>
          <option value="inactive">Inactivo</option>
        </NativeSelect>
        <Button type="submit" size="sm" variant="secondary" disabled={statusPending}>
          Aplicar
        </Button>
      </form>
      <form action={mfaAction}>
        <input type="hidden" name="userId" value={account.id} />
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={mfaPending}
          title="Elimina los factores MFA del usuario"
        >
          Restablecer MFA
        </Button>
      </form>
    </div>
  );
}

export function AccountsTable({
  data,
  currentUserId,
}: {
  data: AccountItem[];
  currentUserId: string;
}) {
  const columns = useMemo<ColumnDef<AccountItem>[]>(
    () => [
      {
        id: "user",
        accessorFn: (a) => `${a.fullName ?? ""} ${a.email}`.trim(),
        header: "Usuario",
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="flex items-center gap-2 truncate font-medium">
              {row.original.fullName ?? "Sin nombre"}
              {row.original.isPlatformAdmin ? <Badge variant="navy">Superadmin</Badge> : null}
            </p>
            <p className="text-muted-foreground truncate text-xs">{row.original.email}</p>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Estado",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      { accessorKey: "organizations", header: "Organizaciones" },
      {
        accessorKey: "createdAt",
        header: "Alta",
        cell: ({ getValue }) => formatDate(getValue<string>()),
      },
      {
        id: "actions",
        header: "Acciones",
        enableSorting: false,
        cell: ({ row }) => <AccountActions account={row.original} currentUserId={currentUserId} />,
      },
    ],
    [currentUserId],
  );
  return (
    <DataTable
      columns={columns}
      data={data}
      searchPlaceholder="Buscar usuario…"
      emptyMessage="No hay usuarios."
    />
  );
}
