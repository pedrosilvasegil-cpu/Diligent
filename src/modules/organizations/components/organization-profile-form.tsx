"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import type { Tables } from "@/types/database";
import { updateOrganizationProfile } from "../actions";

export function OrganizationProfileForm({
  organization,
}: {
  organization: Tables<"organizations">;
}) {
  const [state, action] = useActionState(
    updateOrganizationProfile.bind(null, organization.slug),
    idleState,
  );
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="organizationId" value={organization.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="name" label="Nombre comercial" required errors={fieldErrors(state, "name")}>
          <Input name="name" defaultValue={organization.name} required />
        </FormField>
        <FormField id="legalName" label="Razón social" errors={fieldErrors(state, "legalName")}>
          <Input name="legalName" defaultValue={organization.legal_name ?? ""} />
        </FormField>
        <FormField
          id="taxId"
          label="Identificación tributaria"
          errors={fieldErrors(state, "taxId")}
        >
          <Input name="taxId" defaultValue={organization.tax_id ?? ""} />
        </FormField>
        <FormField id="country" label="País (ISO-2)" errors={fieldErrors(state, "country")}>
          <Input
            name="country"
            defaultValue={organization.country ?? ""}
            maxLength={2}
            className="uppercase"
          />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton>Guardar cambios</SubmitButton>
      </div>
    </form>
  );
}
