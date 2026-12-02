"use client";

import { useActionState, useState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { idleState, type FormState } from "@/lib/action-result";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Confirma o ajusta la calificación final; el ajuste exige justificación. */
export function ApproveForm({
  action,
  levels,
  autoLevel,
}: {
  action: Action;
  levels: { key: string; name: string }[];
  autoLevel: string;
}) {
  const [state, formAction] = useActionState(action, idleState);
  const [level, setLevel] = useState(autoLevel);
  const adjusting = level !== autoLevel;
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <FormField id="ap-level" label="Calificación final" errors={fieldErrors(state, "level")}>
        <NativeSelect name="level" value={level} onChange={(e) => setLevel(e.target.value)}>
          {levels.map((l) => (
            <option key={l.key} value={l.key}>
              {l.name}
              {l.key === autoLevel ? " (resultado automático)" : ""}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField
        id="ap-just"
        label={adjusting ? "Justificación del ajuste" : "Observaciones (opcional)"}
        hint={
          adjusting
            ? "Obligatoria (mínimo 20 caracteres). Queda registrada junto al resultado automático."
            : undefined
        }
        required={adjusting}
        errors={fieldErrors(state, "justification")}
      >
        <Textarea name="justification" rows={3} maxLength={2000} required={adjusting} />
      </FormField>
      <div className="flex justify-end">
        <SubmitButton pendingText="Registrando…">
          {adjusting ? "Ajustar y aprobar" : "Confirmar calificación"}
        </SubmitButton>
      </div>
    </form>
  );
}
