"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  criticalAlerts,
  previewScore,
  requiredDocuments,
  validateAnswers,
  visibleQuestions,
  type Answers,
} from "../engine";
import type { QuestionDef, QuestionnaireDef } from "../types";

type Row = Record<string, string>;

/**
 * Vista previa interactiva: aplica las mismas reglas del motor (condiciones, validaciones,
 * documentación y alertas). No guarda nada.
 */
export function QuestionnairePreview({ definition }: { definition: QuestionnaireDef }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [checked, setChecked] = useState(false);
  const visible = useMemo(() => visibleQuestions(definition, answers), [definition, answers]);
  const visibleIds = new Set(visible.map((q) => q.id));
  const errors = checked ? validateAnswers(definition, answers) : {};
  const set = (id: string, value: unknown) => setAnswers((a) => ({ ...a, [id]: value }));
  const alerts = criticalAlerts(definition, answers);
  const docs = requiredDocuments(definition, answers);
  const score = previewScore(definition, answers);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-8">
        {definition.sections.map((section) => {
          const questions = visible.filter((q) => q.sectionId === section.id);
          if (questions.length === 0) return null;
          return (
            <section key={section.id} className="space-y-4">
              <div>
                <h3 className="text-navy-900 text-lg font-semibold">{section.title}</h3>
                {section.description ? (
                  <p className="text-muted-foreground text-sm">{section.description}</p>
                ) : null}
              </div>
              {questions.map((q) => (
                <div key={q.id} className="space-y-1.5">
                  <label htmlFor={`p-${q.id}`} className="text-sm font-medium">
                    {q.title}
                    {q.required ? <span className="text-destructive"> *</span> : null}
                  </label>
                  {q.description ? (
                    <p className="text-muted-foreground text-xs">{q.description}</p>
                  ) : null}
                  <Control question={q} value={answers[q.id]} onChange={(v) => set(q.id, v)} />
                  {errors[q.id] ? (
                    <p className="text-destructive text-xs font-medium">{errors[q.id]}</p>
                  ) : null}
                </div>
              ))}
            </section>
          );
        })}
        {definition.questions.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aún no hay preguntas.</p>
        ) : null}
        <Button type="button" variant="outline" onClick={() => setChecked(true)}>
          Comprobar validaciones
        </Button>
      </div>
      <aside className="space-y-4 text-sm" aria-label="Resumen de la vista previa">
        <div className="rounded-md border p-3">
          <p className="text-muted-foreground text-xs">Preguntas visibles</p>
          <p className="text-lg font-semibold">
            {visibleIds.size} / {definition.questions.length}
          </p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-muted-foreground text-xs">Puntaje estimado (0-100)</p>
          <p className="text-lg font-semibold">{score ?? "—"}</p>
          <p className="text-muted-foreground text-xs">
            Solo orientativo: la metodología de la empresa lo define.
          </p>
        </div>
        {alerts.length ? (
          <div className="border-destructive/40 rounded-md border p-3">
            <p className="text-destructive font-medium">Alertas críticas</p>
            <ul className="list-disc pl-4">
              {alerts.map((a) => (
                <li key={a.questionId}>
                  {a.title}: {a.answer}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {docs.length ? (
          <div className="rounded-md border p-3">
            <p className="font-medium">Documentación requerida</p>
            <ul className="list-disc pl-4">
              {docs.map((d) => (
                <li key={d.questionId}>
                  {d.title} <span className="text-muted-foreground">({d.reason})</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

export function Control({
  question: q,
  value,
  onChange,
}: {
  question: QuestionDef;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const id = `p-${q.id}`;
  switch (q.type) {
    case "short_text":
      return (
        <Input id={id} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} />
      );
    case "long_text":
      return (
        <Textarea
          id={id}
          rows={3}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "email":
      return (
        <Input
          id={id}
          type="email"
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "number":
      return (
        <Input
          id={id}
          inputMode="decimal"
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "date":
      return (
        <Input
          id={id}
          type="date"
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "dropdown":
      return (
        <NativeSelect
          id={id}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Seleccione…</option>
          {q.options.map((o) => (
            <option key={o.id} value={o.value}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      );
    case "single_choice":
    case "yes_no":
      return (
        <div id={id} role="radiogroup" className="flex flex-wrap gap-4 text-sm">
          {q.options.map((o) => (
            <label key={o.id} className="flex items-center gap-2">
              <input
                type="radio"
                name={id}
                checked={value === o.value}
                onChange={() => onChange(o.value)}
                className="size-4"
              />
              {o.label}
              {o.isCritical ? <Badge variant="destructive">crítica</Badge> : null}
            </label>
          ))}
        </div>
      );
    case "multiple_choice": {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div id={id} className="flex flex-wrap gap-4 text-sm">
          {q.options.map((o) => (
            <label key={o.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={list.includes(o.value)}
                onChange={(e) =>
                  onChange(
                    e.target.checked ? [...list, o.value] : list.filter((x) => x !== o.value),
                  )
                }
                className="size-4"
              />
              {o.label}
            </label>
          ))}
        </div>
      );
    }
    case "file":
      return (
        <Input
          id={id}
          type="file"
          onChange={(e) => onChange(e.target.files?.[0]?.name ?? null)}
          aria-describedby={`${id}-hint`}
        />
      );
    case "shareholders_table":
    case "representatives_table": {
      const rows = (Array.isArray(value) ? value : []) as Row[];
      const shareholders = q.type === "shareholders_table";
      const update = (i: number, key: string, v: string) =>
        onChange(rows.map((r, idx) => (idx === i ? { ...r, [key]: v } : r)));
      return (
        <div id={id} className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
              <Input
                aria-label="Nombre"
                placeholder="Nombre completo"
                value={r.name ?? ""}
                onChange={(e) => update(i, "name", e.target.value)}
              />
              <Input
                aria-label="Documento"
                placeholder="Documento"
                value={r.document ?? ""}
                onChange={(e) => update(i, "document", e.target.value)}
              />
              {shareholders ? (
                <Input
                  aria-label="Porcentaje"
                  placeholder="% participación"
                  inputMode="decimal"
                  value={r.percentage ?? ""}
                  onChange={(e) => update(i, "percentage", e.target.value)}
                />
              ) : (
                <Input
                  aria-label="Cargo"
                  placeholder="Cargo"
                  value={r.position ?? ""}
                  onChange={(e) => update(i, "position", e.target.value)}
                />
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange(rows.filter((_, idx) => idx !== i))}
              >
                Quitar
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange([...rows, { name: "" }])}
          >
            Agregar fila
          </Button>
        </div>
      );
    }
  }
}
