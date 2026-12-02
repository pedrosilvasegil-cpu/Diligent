"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { idleState } from "@/lib/action-result";
import type { Tables } from "@/types/database";
import { updateOrganizationSettings } from "../actions";

const TIMEZONES = [
  "America/Bogota",
  "America/Mexico_City",
  "America/Lima",
  "America/Santiago",
  "America/Argentina/Buenos_Aires",
  "America/Caracas",
  "America/Guayaquil",
  "America/Panama",
  "America/New_York",
  "Europe/Madrid",
  "UTC",
];

export function OrganizationSettingsForm({
  slug,
  settings,
}: {
  slug: string;
  settings: Tables<"organization_settings">;
}) {
  const [state, action] = useActionState(updateOrganizationSettings.bind(null, slug), idleState);
  const timezones = TIMEZONES.includes(settings.timezone)
    ? TIMEZONES
    : [settings.timezone, ...TIMEZONES];
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="organizationId" value={settings.organization_id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="timezone" label="Zona horaria" errors={fieldErrors(state, "timezone")}>
          <NativeSelect name="timezone" defaultValue={settings.timezone}>
            {timezones.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          id="primaryColor"
          label="Color de marca"
          hint="Hexadecimal, ej. #1d4ed8"
          errors={fieldErrors(state, "primaryColor")}
        >
          <Input
            name="primaryColor"
            defaultValue={settings.primary_color ?? ""}
            placeholder="#1d4ed8"
          />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton>Guardar configuración</SubmitButton>
      </div>
    </form>
  );
}
