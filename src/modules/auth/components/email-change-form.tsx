"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage, FormSuccess } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { requestEmailChange } from "../security-actions";

export function EmailChangeForm() {
  const [state, action] = useActionState(requestEmailChange, idleState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} toastOnSuccess={false} />
      {state?.ok && state.message ? <FormSuccess message={state.message} /> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <FormField
          id="new-email"
          label="Nuevo correo electrónico"
          errors={fieldErrors(state, "email")}
        >
          <Input name="email" type="email" autoComplete="email" required />
        </FormField>
        <SubmitButton variant="outline" pendingText="Enviando…">
          Solicitar cambio
        </SubmitButton>
      </div>
    </form>
  );
}
