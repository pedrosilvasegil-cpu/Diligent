"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { NativeSelect } from "@/components/ui/native-select";
import { idleState, type FormState } from "@/lib/action-result";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function StartForm({
  action,
  thirdParties,
  questionnaires,
}: {
  action: Action;
  thirdParties: { id: string; name: string }[];
  questionnaires: { id: string; name: string; version: number }[];
}) {
  const [state, formAction] = useActionState(action, idleState);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3" noValidate>
      <label className="grid gap-1 text-sm">
        Tercero
        <NativeSelect name="thirdPartyId" defaultValue="" required>
          <option value="" disabled>
            Seleccione…
          </option>
          {thirdParties.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="grid gap-1 text-sm">
        Cuestionario
        <NativeSelect name="questionnaireId" defaultValue="" required>
          <option value="" disabled>
            Seleccione…
          </option>
          {questionnaires.map((q) => (
            <option key={q.id} value={q.id}>
              {q.name} (v{q.version})
            </option>
          ))}
        </NativeSelect>
      </label>
      <SubmitButton pendingText="Iniciando…">Iniciar evaluación</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
