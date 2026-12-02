"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { idleState, type FormState } from "@/lib/action-result";
import { deleteRole, duplicateRole } from "../actions";

function useResultToast(state: FormState) {
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message ?? "Cambios guardados.");
    else toast.error(state.error);
  }, [state]);
}

export function RoleRowActions({
  slug,
  roleId,
  isSystem,
  can,
}: {
  slug: string;
  roleId: string;
  isSystem: boolean;
  can: { create: boolean; edit: boolean; delete: boolean };
}) {
  const [dupState, dupAction, dupPending] = useActionState(
    duplicateRole.bind(null, slug),
    idleState,
  );
  const [delState, delAction, delPending] = useActionState(deleteRole.bind(null, slug), idleState);
  const [confirming, setConfirming] = useState(false);
  useResultToast(dupState);
  useResultToast(delState);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!isSystem && can.edit ? (
        <Button asChild size="sm" variant="outline">
          <Link href={`/empresa/${slug}/roles/${roleId}`}>Editar</Link>
        </Button>
      ) : null}
      {can.create ? (
        <form action={dupAction}>
          <input type="hidden" name="roleId" value={roleId} />
          <Button size="sm" variant="outline" disabled={dupPending}>
            Duplicar
          </Button>
        </form>
      ) : null}
      {!isSystem && can.delete ? (
        confirming ? (
          <form action={delAction} className="flex gap-1">
            <input type="hidden" name="roleId" value={roleId} />
            <Button size="sm" variant="destructive" disabled={delPending}>
              Confirmar
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setConfirming(false)}>
              No
            </Button>
          </form>
        ) : (
          <Button size="sm" variant="ghost" type="button" onClick={() => setConfirming(true)}>
            Eliminar
          </Button>
        )
      ) : null}
    </div>
  );
}
