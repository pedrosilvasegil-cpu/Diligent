"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { COUNTRIES } from "@/lib/countries";
import { TAX_ID_TYPES } from "@/lib/tax-id";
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
        <FormField id="country" label="País" errors={fieldErrors(state, "country")}>
          <NativeSelect name="country" defaultValue={organization.country ?? ""}>
            <option value="">Sin especificar</option>
            {Object.entries(COUNTRIES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          id="taxIdType"
          label="Tipo de documento tributario"
          errors={fieldErrors(state, "taxIdType")}
        >
          <NativeSelect name="taxIdType" defaultValue={organization.tax_id_type ?? ""}>
            <option value="">Sin especificar</option>
            {Object.entries(TAX_ID_TYPES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          id="taxId"
          label="RUC o documento tributario"
          errors={fieldErrors(state, "taxId")}
        >
          <Input name="taxId" defaultValue={organization.tax_id ?? ""} />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton>Guardar cambios</SubmitButton>
      </div>
    </form>
  );
}
