"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { idleState, type FormState } from "@/lib/action-result";
import { COUNTRIES } from "@/lib/countries";
import { TAX_ID_KINDS } from "../schemas";
import type { ThirdPartyLookups } from "../queries";

export interface ThirdPartyFormValues {
  personType: "natural" | "legal";
  typeId: string;
  country: string;
  taxIdType: string;
  taxId: string;
  name: string;
  tradeName: string;
  economicActivity: string;
  address: string;
  city: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  businessUnitId: string;
  requestingAreaId: string;
  ownerMembershipId: string;
}

export const EMPTY_VALUES: ThirdPartyFormValues = {
  personType: "legal",
  typeId: "",
  country: "",
  taxIdType: "",
  taxId: "",
  name: "",
  tradeName: "",
  economicActivity: "",
  address: "",
  city: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  businessUnitId: "",
  requestingAreaId: "",
  ownerMembershipId: "",
};

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Formulario de registro y edición de terceros (campos obligatorios y opcionales del módulo). */
export function ThirdPartyForm({
  action,
  lookups,
  values = EMPTY_VALUES,
  submitLabel,
}: {
  action: Action;
  lookups: ThirdPartyLookups;
  values?: ThirdPartyFormValues;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, idleState);
  const possibleDuplicate = state && !state.ok && state.error.startsWith("Posibles duplicados");
  const err = (f: string) => fieldErrors(state, f);
  const types = lookups.types.filter((t) => t.isActive || t.id === values.typeId);

  return (
    <form action={formAction} className="space-y-6" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <FormField id="tp-person" label="Tipo de persona" required errors={err("personType")}>
          <NativeSelect name="personType" defaultValue={values.personType} required>
            <option value="legal">Persona jurídica</option>
            <option value="natural">Persona natural</option>
          </NativeSelect>
        </FormField>
        <FormField id="tp-type" label="Tipo de tercero" required errors={err("typeId")}>
          <NativeSelect name="typeId" defaultValue={values.typeId} required>
            <option value="">Seleccione…</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="tp-country" label="País" errors={err("country")}>
          <NativeSelect name="country" defaultValue={values.country}>
            <option value="">—</option>
            {Object.entries(COUNTRIES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="tp-taxtype" label="Tipo de documento tributario" errors={err("taxIdType")}>
          <NativeSelect name="taxIdType" defaultValue={values.taxIdType}>
            <option value="">—</option>
            {TAX_ID_KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="tp-tax" label="Documento tributario" errors={err("taxId")}>
          <Input name="taxId" defaultValue={values.taxId} maxLength={40} />
        </FormField>
        <FormField
          id="tp-name"
          label="Razón social o nombre completo"
          required
          errors={err("name")}
          className="lg:col-span-2"
        >
          <Input name="name" defaultValue={values.name} maxLength={200} required />
        </FormField>
        <FormField id="tp-trade" label="Nombre comercial" errors={err("tradeName")}>
          <Input name="tradeName" defaultValue={values.tradeName} maxLength={200} />
        </FormField>
        <FormField
          id="tp-activity"
          label="Actividad económica"
          errors={err("economicActivity")}
          className="lg:col-span-2"
        >
          <Input name="economicActivity" defaultValue={values.economicActivity} maxLength={300} />
        </FormField>
        <FormField
          id="tp-address"
          label="Dirección"
          errors={err("address")}
          className="lg:col-span-2"
        >
          <Input name="address" defaultValue={values.address} maxLength={300} />
        </FormField>
        <FormField id="tp-city" label="Ciudad" errors={err("city")}>
          <Input name="city" defaultValue={values.city} maxLength={120} />
        </FormField>
        <FormField id="tp-contact" label="Persona de contacto" errors={err("contactName")}>
          <Input name="contactName" defaultValue={values.contactName} maxLength={200} />
        </FormField>
        <FormField id="tp-email" label="Correo de contacto" errors={err("contactEmail")}>
          <Input name="contactEmail" type="email" defaultValue={values.contactEmail} />
        </FormField>
        <FormField id="tp-phone" label="Teléfono" errors={err("contactPhone")}>
          <Input name="contactPhone" defaultValue={values.contactPhone} maxLength={40} />
        </FormField>
        <FormField id="tp-unit" label="Unidad de negocio" errors={err("businessUnitId")}>
          <NativeSelect name="businessUnitId" defaultValue={values.businessUnitId}>
            <option value="">—</option>
            {lookups.units
              .filter((u) => u.isActive || u.id === values.businessUnitId)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </NativeSelect>
        </FormField>
        <FormField id="tp-area" label="Área solicitante" errors={err("requestingAreaId")}>
          <NativeSelect name="requestingAreaId" defaultValue={values.requestingAreaId}>
            <option value="">—</option>
            {lookups.areas
              .filter((a) => a.isActive || a.id === values.requestingAreaId)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </NativeSelect>
        </FormField>
        <FormField id="tp-owner" label="Responsable interno" errors={err("ownerMembershipId")}>
          <NativeSelect name="ownerMembershipId" defaultValue={values.ownerMembershipId}>
            <option value="">—</option>
            {lookups.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>
      {possibleDuplicate ? (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="confirmSimilar" value="on" className="size-4" />
          Registrar de todos modos
        </label>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton pendingText="Guardando…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
