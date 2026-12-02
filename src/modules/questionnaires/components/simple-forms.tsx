"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { idleState, type FormState } from "@/lib/action-result";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function QuestionnaireForm({
  action,
  types,
  values,
  submitLabel,
}: {
  action: Action;
  types: { id: string; name: string; is_active: boolean }[];
  values?: { name: string; description: string; typeIds: string[] };
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, idleState);
  const err = (f: string) => fieldErrors(state, f);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="qn-name" label="Nombre" required errors={err("name")}>
          <Input name="name" defaultValue={values?.name} maxLength={150} required />
        </FormField>
        <FormField id="qn-desc" label="Descripción" errors={err("description")}>
          <Textarea
            name="description"
            rows={2}
            defaultValue={values?.description}
            maxLength={1000}
          />
        </FormField>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Aplica a los tipos de tercero</legend>
        <p className="text-muted-foreground text-xs">Sin selección, aplica a todos.</p>
        <div className="flex flex-wrap gap-4 text-sm">
          {types
            .filter((t) => t.is_active || values?.typeIds.includes(t.id))
            .map((t) => (
              <label key={t.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="typeIds"
                  value={t.id}
                  defaultChecked={values?.typeIds.includes(t.id)}
                  className="size-4"
                />
                {t.name}
              </label>
            ))}
        </div>
      </fieldset>
      <div className="flex justify-end">
        <SubmitButton pendingText="Guardando…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}

export function SectionForm({
  action,
  values,
  submitLabel,
}: {
  action: Action;
  values?: { title: string; description: string };
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, idleState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && !values) ref.current?.reset();
  }, [state, values]);
  const err = (f: string) => fieldErrors(state, f);
  return (
    <form ref={ref} action={formAction} className="space-y-3" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="sec-title" label="Título de la sección" required errors={err("title")}>
          <Input name="title" defaultValue={values?.title} maxLength={150} required />
        </FormField>
        <FormField id="sec-desc" label="Descripción" errors={err("description")}>
          <Input name="description" defaultValue={values?.description} maxLength={1000} />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Guardando…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}

export function NotesForm({ action, value }: { action: Action; value: string }) {
  const [state, formAction] = useActionState(action, idleState);
  return (
    <form action={formAction} className="space-y-3" noValidate>
      <FormMessage state={state} />
      <FormField
        id="notes"
        label="Notas de la versión"
        hint="Qué cambia respecto de la versión anterior"
        errors={fieldErrors(state, "changeNotes")}
      >
        <Textarea name="changeNotes" rows={2} defaultValue={value} maxLength={1000} />
      </FormField>
      <div className="flex justify-end">
        <SubmitButton variant="outline" pendingText="Guardando…">
          Guardar notas
        </SubmitButton>
      </div>
    </form>
  );
}
