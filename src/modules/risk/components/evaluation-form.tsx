"use client";

import { useActionState, useMemo, useState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { idleState, type FormState } from "@/lib/action-result";
import { Control } from "@/modules/questionnaires/components/preview";
import { visibleQuestions, type Answers } from "@/modules/questionnaires/engine";
import type { QuestionnaireDef } from "@/modules/questionnaires/types";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Captura de respuestas (con «no aplica» y hallazgos). El cálculo ocurre en el servidor al enviar. */
export function EvaluationForm({
  action,
  definition,
  initialAnswers,
  initialNotApplicable,
  findings,
}: {
  action: Action;
  definition: QuestionnaireDef;
  initialAnswers: Answers;
  initialNotApplicable: string[];
  findings: { key: string; name: string }[];
}) {
  const [state, formAction] = useActionState(action, idleState);
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [na, setNa] = useState<string[]>(initialNotApplicable);
  const [selected, setSelected] = useState<string[]>([]);
  const visible = useMemo(() => visibleQuestions(definition, answers), [definition, answers]);
  const toggle = (list: string[], v: string, on: boolean) =>
    on ? [...list.filter((x) => x !== v), v] : list.filter((x) => x !== v);

  return (
    <form action={formAction} className="space-y-8" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="answers" value={JSON.stringify(answers)} />
      <input
        type="hidden"
        name="notApplicable"
        value={JSON.stringify(na.filter((id) => visible.some((q) => q.id === id)))}
      />
      <input type="hidden" name="findings" value={selected.join(",")} />
      {definition.sections.map((section) => {
        const questions = visible.filter((q) => q.sectionId === section.id);
        if (!questions.length) return null;
        return (
          <section key={section.id} className="space-y-4">
            <h3 className="text-navy-900 text-lg font-semibold">{section.title}</h3>
            {questions.map((q) => {
              const isNa = na.includes(q.id);
              return (
                <div key={q.id} className="space-y-1.5">
                  <label htmlFor={`p-${q.id}`} className="text-sm font-medium">
                    {q.title}
                    {q.required ? <span className="text-destructive"> *</span> : null}
                    {q.isScored ? null : (
                      <span className="text-muted-foreground ml-2 text-xs">(informativa)</span>
                    )}
                  </label>
                  {q.description ? (
                    <p className="text-muted-foreground text-xs">{q.description}</p>
                  ) : null}
                  {isNa ? (
                    <p className="text-muted-foreground text-sm italic">No aplica</p>
                  ) : (
                    <Control
                      question={q}
                      value={answers[q.id]}
                      onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
                    />
                  )}
                  <label className="text-muted-foreground flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="size-3.5"
                      checked={isNa}
                      onChange={(e) => setNa((l) => toggle(l, q.id, e.target.checked))}
                    />
                    Esta pregunta no aplica al tercero
                  </label>
                </div>
              );
            })}
          </section>
        );
      })}
      {findings.length ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Hallazgos identificados</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            {findings.map((f) => (
              <label key={f.key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={selected.includes(f.key)}
                  onChange={(e) => setSelected((l) => toggle(l, f.key, e.target.checked))}
                />
                {f.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton pendingText="Calculando…">Calcular riesgo</SubmitButton>
      </div>
    </form>
  );
}
