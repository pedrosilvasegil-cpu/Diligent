"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import type { Button } from "@/components/ui/button";
import { idleState, type FormState } from "@/lib/action-result";

/** Botón que ejecuta una Server Action ya enlazada (publicar, mover, eliminar…) y muestra su resultado. */
export function ActionButton({
  action,
  label,
  pendingText = "Procesando…",
  variant = "outline",
  size = "sm",
  title,
}: {
  action: (prev: FormState) => Promise<FormState>;
  label: React.ReactNode;
  pendingText?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  title?: string;
}) {
  const [state, formAction] = useActionState(action, idleState);
  return (
    <form action={formAction} className="inline-flex flex-col gap-1">
      <SubmitButton
        size={size}
        variant={variant}
        pendingText={pendingText}
        title={title}
        aria-label={title}
      >
        {label}
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
