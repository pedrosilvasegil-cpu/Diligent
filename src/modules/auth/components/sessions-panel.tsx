"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { idleState } from "@/lib/action-result";
import { signOutEverywhere, signOutOtherSessions } from "../security-actions";

export function SessionsPanel() {
  const [state, action] = useActionState(signOutOtherSessions, idleState);
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">
        Su sesión se cierra automáticamente tras un periodo de inactividad y al alcanzar su duración
        máxima. Si sospecha que alguien más accedió a su cuenta, cierre las sesiones activas.
      </p>
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-3">
        <form action={action}>
          <SubmitButton variant="outline" pendingText="Cerrando…">
            Cerrar sesión en otros dispositivos
          </SubmitButton>
        </form>
        <form action={signOutEverywhere}>
          <SubmitButton variant="destructive" pendingText="Cerrando…">
            Cerrar todas las sesiones
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}
