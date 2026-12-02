"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { updateProfile } from "../security-actions";

export function ProfileForm({ fullName, email }: { fullName: string | null; email: string }) {
  const [state, action] = useActionState(updateProfile, idleState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="fullName"
          label="Nombre completo"
          required
          errors={fieldErrors(state, "fullName")}
        >
          <Input name="fullName" defaultValue={fullName ?? ""} autoComplete="name" required />
        </FormField>
        <FormField
          id="email-current"
          label="Correo electrónico"
          hint="Para cambiarlo use la opción de abajo."
        >
          <Input value={email} readOnly disabled />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton>Guardar perfil</SubmitButton>
      </div>
    </form>
  );
}
