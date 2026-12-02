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

const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export function OrganizationSettingsForm({
  slug,
  settings,
  timezones,
}: {
  slug: string;
  settings: Tables<"organization_settings">;
  /** Zonas horarias IANA disponibles (las calcula el servidor). */
  timezones: string[];
}) {
  const [state, action] = useActionState(updateOrganizationSettings.bind(null, slug), idleState);
  const zones = timezones.includes(settings.timezone)
    ? timezones
    : [settings.timezone, ...timezones];
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="organizationId" value={settings.organization_id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="timezone" label="Zona horaria" errors={fieldErrors(state, "timezone")}>
          <NativeSelect name="timezone" defaultValue={settings.timezone}>
            {zones.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          id="dateFormat"
          label="Formato de fecha"
          errors={fieldErrors(state, "dateFormat")}
        >
          <NativeSelect name="dateFormat" defaultValue={settings.date_format}>
            <option value="dd/MM/yyyy">dd/mm/aaaa</option>
            <option value="MM/dd/yyyy">mm/dd/aaaa</option>
            <option value="yyyy-MM-dd">aaaa-mm-dd</option>
          </NativeSelect>
        </FormField>
        <FormField id="currency" label="Moneda (ISO 4217)" errors={fieldErrors(state, "currency")}>
          <Input
            name="currency"
            defaultValue={settings.currency}
            maxLength={3}
            className="uppercase"
          />
        </FormField>
        <FormField
          id="fiscalYearStartMonth"
          label="Inicio del año fiscal"
          errors={fieldErrors(state, "fiscalYearStartMonth")}
        >
          <NativeSelect
            name="fiscalYearStartMonth"
            defaultValue={String(settings.fiscal_year_start_month)}
          >
            {MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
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
      <label className="bg-muted/40 flex items-start gap-3 rounded-lg border p-3 text-sm">
        <input
          type="checkbox"
          name="requireMfa"
          defaultChecked={settings.require_mfa}
          className="mt-0.5 size-4 accent-[var(--primary)]"
        />
        <span>
          <span className="text-navy-900 block font-medium">
            Exigir autenticación en dos pasos (MFA)
          </span>
          <span className="text-muted-foreground">
            Todos los usuarios de la organización deberán configurar MFA para acceder. Quien aún no
            lo tenga será dirigido a activarlo.
          </span>
        </span>
      </label>
      <div className="flex justify-end">
        <SubmitButton>Guardar configuración</SubmitButton>
      </div>
    </form>
  );
}
