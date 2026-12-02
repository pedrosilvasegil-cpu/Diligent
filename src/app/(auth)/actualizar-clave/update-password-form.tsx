"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { updatePassword } from "@/modules/auth/actions";

export function UpdatePasswordForm() {
  const [state, action] = useActionState(updatePassword, idleState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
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
      <SubmitButton className="w-full">Guardar contraseña</SubmitButton>
    </form>
  );
}
