"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { idleState, type FormState } from "@/lib/action-result";
import type { MethodologyFields } from "../config";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const AREAS: { name: keyof MethodologyFields; label: string; hint: string; rows: number }[] = [
  {
    name: "levels",
    label: "Niveles y umbrales",
    hint: "Una línea por nivel, de menor a mayor: clave | nombre | puntaje mínimo | equivalencia (low, medium, high, critical). Ej.: low | Bajo | 0 | low",
    rows: 4,
  },
  {
    name: "categories",
    label: "Ponderación por categoría",
    hint: "Categoría | peso. Las categorías sin línea pesan 1. Ej.: Integridad | 2",
    rows: 3,
  },
  {
    name: "countries",
    label: "Factores por país",
    hint: "Código ISO de 2 letras | puntos adicionales. Ej.: VE | 15",
    rows: 3,
  },
  {
    name: "activities",
    label: "Factores por actividad económica",
    hint: "Texto que contiene la actividad | puntos. Ej.: minería | 10",
    rows: 3,
  },
  {
    name: "types",
    label: "Factores por tipo de tercero",
    hint: "Clave del tipo | puntos. Ej.: intermediary | 8",
    rows: 3,
  },
  {
    name: "findings",
    label: "Hallazgos (factores que marca el evaluador)",
    hint: "clave | nombre | puntos. Ej.: pep | Persona expuesta políticamente | 20",
    rows: 3,
  },
  {
    name: "rules",
    label: "Reglas que elevan el nivel",
    hint: "id | nombre | condición | nivel mínimo. Condiciones: critical, score>=80, category:Integridad>=70, factor:country=VE, finding=pep. Ej.: pep | PEP | finding=pep | high",
    rows: 4,
  },
];

export function MethodologyForm({
  action,
  fields,
  changeNotes,
  readOnly,
}: {
  action: Action;
  fields: MethodologyFields;
  changeNotes?: string | null;
  readOnly?: boolean;
}) {
  const [state, formAction] = useActionState(action, idleState);
  const err = (f: string) => fieldErrors(state, f);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <fieldset disabled={readOnly} className="space-y-4">
        {AREAS.map((a) => (
          <FormField
            key={a.name}
            id={`m-${a.name}`}
            label={a.label}
            hint={a.hint}
            errors={err(a.name)}
          >
            <Textarea
              name={a.name}
              rows={a.rows}
              defaultValue={fields[a.name]}
              className="font-mono text-xs"
            />
          </FormField>
        ))}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField id="m-na" label="Respuestas «no aplica»" errors={err("naPolicy")}>
            <NativeSelect name="naPolicy" defaultValue={fields.naPolicy}>
              <option value="exclude">Excluir del cálculo</option>
              <option value="zero">Contar como 0 puntos</option>
              <option value="max">Contar como riesgo máximo</option>
            </NativeSelect>
          </FormField>
          <FormField id="m-missing" label="Preguntas sin responder" errors={err("missingPolicy")}>
            <NativeSelect name="missingPolicy" defaultValue={fields.missingPolicy}>
              <option value="exclude">Excluir (con advertencia)</option>
              <option value="max">Contar como riesgo máximo</option>
              <option value="block">Bloquear el cálculo</option>
            </NativeSelect>
          </FormField>
          <FormField
            id="m-coverage"
            label="Cobertura mínima (%)"
            hint="Peso respondido exigido."
            errors={err("minCoverage")}
          >
            <Input name="minCoverage" inputMode="decimal" defaultValue={fields.minCoverage} />
          </FormField>
          <FormField
            id="m-factor"
            label="Tope de puntos por factores"
            errors={err("maxFactorPoints")}
          >
            <Input
              name="maxFactorPoints"
              inputMode="decimal"
              defaultValue={fields.maxFactorPoints}
            />
          </FormField>
          <FormField
            id="m-critical"
            label="Nivel mínimo ante alerta crítica"
            hint="Clave del nivel; vacío = solo informar."
            errors={err("criticalMinLevel")}
          >
            <Input name="criticalMinLevel" defaultValue={fields.criticalMinLevel} />
          </FormField>
          <FormField
            id="m-validity"
            label="Vigencia de la aprobación (días)"
            errors={err("validityDays")}
          >
            <Input name="validityDays" inputMode="numeric" defaultValue={fields.validityDays} />
          </FormField>
        </div>
        <FormField id="m-notes" label="Notas del cambio" errors={err("changeNotes")}>
          <Textarea name="changeNotes" rows={2} maxLength={1000} defaultValue={changeNotes ?? ""} />
        </FormField>
      </fieldset>
      {readOnly ? null : (
        <div className="flex justify-end">
          <SubmitButton>Guardar borrador</SubmitButton>
        </div>
      )}
    </form>
  );
}
