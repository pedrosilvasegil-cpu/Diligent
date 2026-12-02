"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { changePassword } from "../security-actions";

export function ChangePasswordForm() {
  const [state, action] = useActionState(changePassword, idleState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <FormField id="current" label="Contraseña actual" errors={fieldErrors(state, "current")}>
        <Input name="current" type="password" autoComplete="current-password" required />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="password"
          label="Nueva contraseña"
          hint="Mínimo 10 caracteres, con mayúsculas, minúsculas y números."
          errors={fieldErrors(state, "password")}
        >
          <Input name="password" type="password" autoComplete="new-password" required />
        </FormField>
        <FormField id="confirm" label="Confirmar contraseña" errors={fieldErrors(state, "confirm")}>
          <Input name="confirm" type="password" autoComplete="new-password" required />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Actualizando…">Cambiar contraseña</SubmitButton>
      </div>
    </form>
  );
}
