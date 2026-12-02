"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { signIn } from "@/modules/auth/actions";

export function LoginForm({ next, linkError }: { next?: string; linkError?: string }) {
  const [state, action] = useActionState(signIn, idleState);
  return (
    <form action={action} className="space-y-4" noValidate>
      {linkError ? (
        <Alert variant="destructive">
          <AlertDescription>{linkError}</AlertDescription>
        </Alert>
      ) : null}
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <FormField id="email" label="Correo electrónico" errors={fieldErrors(state, "email")}>
        <Input name="email" type="email" autoComplete="email" required />
      </FormField>
      <FormField id="password" label="Contraseña" errors={fieldErrors(state, "password")}>
        <Input name="password" type="password" autoComplete="current-password" required />
      </FormField>
      <SubmitButton className="w-full" pendingText="Ingresando…">
        Ingresar
      </SubmitButton>
      <p className="text-center text-sm">
        <Link href="/recuperar" className="text-primary hover:underline">
          ¿Olvidó su contraseña?
        </Link>
      </p>
    </form>
  );
}
