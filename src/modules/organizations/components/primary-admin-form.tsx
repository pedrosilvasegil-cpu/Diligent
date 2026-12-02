"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { NativeSelect } from "@/components/ui/native-select";
import { idleState } from "@/lib/action-result";
import { setPrimaryAdmin } from "../actions";

export interface AdminCandidate {
  userId: string;
  label: string;
  roleName: string;
}

export function PrimaryAdminForm({
  organizationId,
  currentUserId,
  candidates,
}: {
  organizationId: string;
  currentUserId: string | null;
  candidates: AdminCandidate[];
}) {
  const [state, action] = useActionState(setPrimaryAdmin, idleState);
  if (!candidates.length) {
    return (
      <p className="text-muted-foreground text-sm">
        Aún no hay un Propietario o Administrador. Invítelo desde la sección de usuarios para poder
        asignarlo.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="organizationId" value={organizationId} />
      <NativeSelect
        name="userId"
        aria-label="Administrador principal"
        defaultValue={currentUserId ?? ""}
      >
        {!currentUserId ? <option value="">Seleccione un usuario…</option> : null}
        {candidates.map((c) => (
          <option key={c.userId} value={c.userId}>
            {c.label} · {c.roleName}
          </option>
        ))}
      </NativeSelect>
      <SubmitButton pendingText="Asignando…">Asignar administrador principal</SubmitButton>
    </form>
  );
}
