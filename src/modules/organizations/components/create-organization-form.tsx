"use client";

import { useActionState, useState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { idleState } from "@/lib/action-result";
import { slugify } from "@/lib/utils";
import { createOrganization } from "../actions";

export function CreateOrganizationForm() {
  const [state, action] = useActionState(createOrganization, idleState);
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);

  return (
    <form action={action} className="space-y-6" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="name" label="Nombre comercial" required errors={fieldErrors(state, "name")}>
          <Input
            name="name"
            required
            onChange={(e) => !slugEdited && setSlug(slugify(e.target.value))}
          />
        </FormField>
        <FormField
          id="slug"
          label="Identificador (URL)"
          required
          hint="Se usa en /empresa/<identificador>."
          errors={fieldErrors(state, "slug")}
        >
          <Input
            name="slug"
            required
            value={slug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value);
            }}
          />
        </FormField>
        <FormField id="legalName" label="Razón social" errors={fieldErrors(state, "legalName")}>
          <Input name="legalName" />
        </FormField>
        <FormField
          id="taxId"
          label="Identificación tributaria"
          errors={fieldErrors(state, "taxId")}
        >
          <Input name="taxId" />
        </FormField>
        <FormField
          id="country"
          label="País (ISO-2)"
          hint="Ej.: CO, MX, PE, ES"
          errors={fieldErrors(state, "country")}
        >
          <Input name="country" maxLength={2} className="uppercase" />
        </FormField>
      </div>
      <Separator />
      <div className="space-y-1">
        <p className="text-navy-900 font-medium">Límites (opcional)</p>
        <p className="text-muted-foreground text-sm">
          Vacío significa sin límite. Puede cambiarlos después.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="maxUsers" label="Máximo de usuarios" errors={fieldErrors(state, "maxUsers")}>
          <Input name="maxUsers" inputMode="numeric" />
        </FormField>
        <FormField
          id="maxStorageMb"
          label="Almacenamiento máximo (MB)"
          errors={fieldErrors(state, "maxStorageMb")}
        >
          <Input name="maxStorageMb" inputMode="numeric" />
        </FormField>
      </div>
      <Separator />
      <div className="space-y-1">
        <p className="text-navy-900 font-medium">Propietario (opcional)</p>
        <p className="text-muted-foreground text-sm">
          Recibirá una invitación por correo con el rol Propietario y quedará como administrador
          principal.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="ownerEmail"
          label="Correo del propietario"
          errors={fieldErrors(state, "ownerEmail")}
        >
          <Input name="ownerEmail" type="email" />
        </FormField>
        <FormField
          id="ownerName"
          label="Nombre del propietario"
          errors={fieldErrors(state, "ownerName")}
        >
          <Input name="ownerName" />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Creando…">Crear organización</SubmitButton>
      </div>
    </form>
  );
}
