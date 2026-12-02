"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { createThirdParty } from "../actions";

export function CreateThirdPartyForm({ slug }: { slug: string }) {
  const [state, action] = useActionState(createThirdParty.bind(null, slug), idleState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <FormField
          id="tp-name"
          label="Nombre o razón social"
          required
          errors={fieldErrors(state, "name")}
        >
          <Input name="name" required />
        </FormField>
        <FormField
          id="tp-tax"
          label="Identificación tributaria"
          errors={fieldErrors(state, "taxId")}
        >
          <Input name="taxId" />
        </FormField>
        <FormField id="tp-country" label="País (ISO-2)" errors={fieldErrors(state, "country")}>
          <Input name="country" maxLength={2} className="uppercase" />
        </FormField>
        <FormField
          id="tp-category"
          label="Categoría"
          hint="Proveedor, cliente, aliado…"
          errors={fieldErrors(state, "category")}
        >
          <Input name="category" />
        </FormField>
        <FormField
          id="tp-email"
          label="Correo de contacto"
          errors={fieldErrors(state, "contactEmail")}
        >
          <Input name="contactEmail" type="email" />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Registrando…">Registrar tercero</SubmitButton>
      </div>
    </form>
  );
}
