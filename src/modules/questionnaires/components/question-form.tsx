"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { idleState, type FormState } from "@/lib/action-result";
import { formatOptions } from "../schemas";
import { OPERATORS, QUESTION_TYPES, type QuestionDef, type SectionDef } from "../types";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const n = (v: number | undefined) => (v === undefined ? "" : String(v));

/** Alta y edición de una pregunta (tipo, validaciones, puntaje, ponderación, documentación y condición). */
export function QuestionForm({
  action,
  sections,
  sectionId,
  question,
  earlier,
  submitLabel,
}: {
  action: Action;
  sections: SectionDef[];
  sectionId: string;
  question?: QuestionDef;
  /** Preguntas que preceden a esta (únicas elegibles como condición). */
  earlier: { id: string; title: string }[];
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, idleState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && !question) ref.current?.reset();
  }, [state, question]);
  const err = (f: string) => fieldErrors(state, f);
  const v = question?.validation ?? {};
  const c = question?.condition;
  const condValue = c
    ? Array.isArray(c.value)
      ? c.value.join(", ")
      : c.value == null
        ? ""
        : String(c.value)
    : "";

  return (
    <form ref={ref} action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField id="q-section" label="Sección" required errors={err("sectionId")}>
          <NativeSelect name="sectionId" defaultValue={question?.sectionId ?? sectionId} required>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="q-type" label="Tipo de pregunta" required errors={err("type")}>
          <NativeSelect name="type" defaultValue={question?.type ?? "short_text"} required>
            {Object.entries(QUESTION_TYPES).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          id="q-title"
          label="Título"
          required
          errors={err("title")}
          className="lg:col-span-2"
        >
          <Input name="title" defaultValue={question?.title} maxLength={300} required />
        </FormField>
        <FormField
          id="q-desc"
          label="Descripción o ayuda"
          errors={err("description")}
          className="lg:col-span-2"
        >
          <Input name="description" defaultValue={question?.description ?? ""} maxLength={1000} />
        </FormField>
        <FormField
          id="q-cat"
          label="Categoría de riesgo"
          hint="Para ponderar por categoría"
          errors={err("category")}
        >
          <Input name="category" defaultValue={question?.category ?? ""} maxLength={80} />
        </FormField>
        <div className="flex flex-col justify-end gap-2 pb-1 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="required"
              defaultChecked={question?.required}
              className="size-4"
            />
            Obligatoria
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="isScored"
              defaultChecked={question?.isScored}
              className="size-4"
            />
            Calificable (suma al riesgo)
          </label>
        </div>
        <FormField
          id="q-weight"
          label="Ponderación"
          hint="0 a 100; solo si es calificable"
          errors={err("weight")}
        >
          <Input
            name="weight"
            inputMode="decimal"
            defaultValue={question ? String(question.weight) : "1"}
          />
        </FormField>
        <FormField
          id="q-options"
          label="Opciones de respuesta"
          hint="Una por línea: Etiqueta | puntaje 0-100 | critica | doc. Ej.: «Sí | 80 | critica | doc». Solo para selección, lista y sí/no."
          errors={err("optionsText")}
          className="sm:col-span-2 lg:col-span-4"
        >
          <Textarea
            name="optionsText"
            rows={4}
            defaultValue={question ? formatOptions(question.options) : ""}
            placeholder={"Sí | 80 | critica | doc\nNo | 0"}
          />
        </FormField>
      </div>

      <details className="rounded-md border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Validaciones y documentación
        </summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="q-minlen" label="Texto: mínimo de caracteres" errors={err("minLength")}>
            <Input name="minLength" inputMode="numeric" defaultValue={n(v.minLength)} />
          </FormField>
          <FormField id="q-maxlen" label="Texto: máximo de caracteres" errors={err("maxLength")}>
            <Input name="maxLength" inputMode="numeric" defaultValue={n(v.maxLength)} />
          </FormField>
          <FormField id="q-min" label="Número: mínimo" errors={err("min")}>
            <Input name="min" inputMode="decimal" defaultValue={n(v.min)} />
          </FormField>
          <FormField id="q-max" label="Número: máximo" errors={err("max")}>
            <Input name="max" inputMode="decimal" defaultValue={n(v.max)} />
          </FormField>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="integer" defaultChecked={v.integer} className="size-4" />
            Solo enteros
          </label>
          <FormField id="q-mind" label="Fecha: desde" errors={err("minDate")}>
            <Input name="minDate" type="date" defaultValue={v.minDate ?? ""} />
          </FormField>
          <FormField id="q-maxd" label="Fecha: hasta" errors={err("maxDate")}>
            <Input name="maxDate" type="date" defaultValue={v.maxDate ?? ""} />
          </FormField>
          <FormField id="q-minsel" label="Selección múltiple: mínimo" errors={err("minSelections")}>
            <Input name="minSelections" inputMode="numeric" defaultValue={n(v.minSelections)} />
          </FormField>
          <FormField id="q-maxsel" label="Selección múltiple: máximo" errors={err("maxSelections")}>
            <Input name="maxSelections" inputMode="numeric" defaultValue={n(v.maxSelections)} />
          </FormField>
          <FormField id="q-minrows" label="Tablas: mínimo de filas" errors={err("minRows")}>
            <Input name="minRows" inputMode="numeric" defaultValue={n(v.minRows)} />
          </FormField>
          <FormField id="q-maxrows" label="Tablas: máximo de filas" errors={err("maxRows")}>
            <Input name="maxRows" inputMode="numeric" defaultValue={n(v.maxRows)} />
          </FormField>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              name="requiresDocument"
              defaultChecked={question?.requiresDocument}
              className="size-4"
            />
            Requiere documento de respaldo
          </label>
          <FormField
            id="q-dochint"
            label="Indicación del documento"
            errors={err("documentHint")}
            className="sm:col-span-2"
          >
            <Input
              name="documentHint"
              defaultValue={question?.documentHint ?? ""}
              maxLength={300}
            />
          </FormField>
        </div>
      </details>

      <details className="rounded-md border p-3" open={Boolean(c)}>
        <summary className="cursor-pointer text-sm font-medium">Visualización condicional</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <FormField
            id="q-cq"
            label="Mostrar solo si la pregunta…"
            errors={err("conditionQuestionId")}
          >
            <NativeSelect name="conditionQuestionId" defaultValue={c?.questionId ?? ""}>
              <option value="">Sin condición (siempre visible)</option>
              {earlier.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField id="q-cop" label="…operador" errors={err("conditionOperator")}>
            <NativeSelect name="conditionOperator" defaultValue={c?.operator ?? ""}>
              <option value="">—</option>
              {Object.entries(OPERATORS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <FormField
            id="q-cval"
            label="…valor"
            hint="Para opciones use el valor interno (ej.: yes, no)"
            errors={err("conditionValue")}
          >
            <Input name="conditionValue" defaultValue={condValue} maxLength={300} />
          </FormField>
        </div>
      </details>

      <div className="flex justify-end">
        <SubmitButton pendingText="Guardando…">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
