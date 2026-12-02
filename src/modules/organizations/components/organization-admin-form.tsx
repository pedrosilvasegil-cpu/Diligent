"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { idleState } from "@/lib/action-result";
import { updateOrganizationByAdmin } from "../actions";

interface Props {
  organization: {
    id: string;
    name: string;
    legal_name: string | null;
    tax_id: string | null;
    country: string | null;
    max_users: number | null;
    max_storage_mb: number | null;
  };
}

/** Datos generales y límites (solo superadministrador). Vacío = sin límite. */
export function OrganizationAdminForm({ organization: o }: Props) {
  const [state, action] = useActionState(updateOrganizationByAdmin, idleState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="organizationId" value={o.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="name" label="Nombre comercial" required errors={fieldErrors(state, "name")}>
          <Input name="name" required defaultValue={o.name} />
        </FormField>
        <FormField id="legalName" label="Razón social" errors={fieldErrors(state, "legalName")}>
          <Input name="legalName" defaultValue={o.legal_name ?? ""} />
        </FormField>
        <FormField
          id="taxId"
          label="Identificación tributaria"
          errors={fieldErrors(state, "taxId")}
        >
          <Input name="taxId" defaultValue={o.tax_id ?? ""} />
        </FormField>
        <FormField id="country" label="País (ISO-2)" errors={fieldErrors(state, "country")}>
          <Input
            name="country"
            maxLength={2}
            className="uppercase"
            defaultValue={o.country ?? ""}
          />
        </FormField>
        <FormField
          id="maxUsers"
          label="Límite de usuarios"
          hint="Vacío = sin límite. Cuenta usuarios invitados y activos."
          errors={fieldErrors(state, "maxUsers")}
        >
          <Input name="maxUsers" inputMode="numeric" defaultValue={o.max_users ?? ""} />
        </FormField>
        <FormField
          id="maxStorageMb"
          label="Límite de almacenamiento (MB)"
          hint="Vacío = sin límite. Bloquea nuevas cargas al alcanzarlo."
          errors={fieldErrors(state, "maxStorageMb")}
        >
          <Input name="maxStorageMb" inputMode="numeric" defaultValue={o.max_storage_mb ?? ""} />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Guardando…">Guardar cambios</SubmitButton>
      </div>
    </form>
  );
}
