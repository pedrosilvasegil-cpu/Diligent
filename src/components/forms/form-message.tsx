"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import { useEffect } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { FormState } from "@/lib/action-result";

/** Muestra el resultado de una Server Action (alerta en línea y notificación). */
export function FormMessage({
  state,
  toastOnSuccess = true,
}: {
  state: FormState<unknown>;
  toastOnSuccess?: boolean;
}) {
  useEffect(() => {
    if (state?.ok && state.message && toastOnSuccess) toast.success(state.message);
  }, [state, toastOnSuccess]);

  if (!state || state.ok) return null;
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertDescription>{state.error}</AlertDescription>
    </Alert>
  );
}

export function FormSuccess({ message }: { message: string }) {
  return (
    <Alert variant="success">
      <CircleCheck />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

/** Errores de un campo concreto a partir del estado de la acción. */
export function fieldErrors(state: FormState<unknown>, field: string): string[] | undefined {
  return state && !state.ok ? state.fieldErrors?.[field] : undefined;
}
