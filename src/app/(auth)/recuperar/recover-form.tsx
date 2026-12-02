"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage, FormSuccess } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { requestPasswordReset } from "@/modules/auth/actions";

export function RecoverForm() {
  const [state, action] = useActionState(requestPasswordReset, idleState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} toastOnSuccess={false} />
      {state?.ok && state.message ? <FormSuccess message={state.message} /> : null}
      <FormField id="email" label="Correo electrónico" errors={fieldErrors(state, "email")}>
        <Input name="email" type="email" autoComplete="email" required />
      </FormField>
      <SubmitButton className="w-full" pendingText="Enviando…">
        Enviar enlace
      </SubmitButton>
      <p className="text-center text-sm">
        <Link href="/login" className="text-primary hover:underline">
          Volver a iniciar sesión
        </Link>
      </p>
    </form>
  );
}
