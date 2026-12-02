"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { verifyMfaChallenge } from "../actions";

export function MfaChallengeForm({ next }: { next?: string }) {
  const [state, action] = useActionState(verifyMfaChallenge, idleState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <FormField
        id="code"
        label="Código de verificación"
        hint="Abra su aplicación de autenticación e ingrese el código de 6 dígitos."
        errors={fieldErrors(state, "code")}
      >
        <Input
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          autoFocus
          required
          className="text-center text-lg tracking-[0.4em]"
        />
      </FormField>
      <SubmitButton className="w-full" pendingText="Verificando…">
        Verificar
      </SubmitButton>
    </form>
  );
}
