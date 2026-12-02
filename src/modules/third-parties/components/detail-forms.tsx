"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { idleState, type FormState } from "@/lib/action-result";
import { COUNTRIES } from "@/lib/countries";
import { DOCUMENT_TYPES, RELATED_ROLES } from "../schemas";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Formulario genérico que se reinicia tras un guardado correcto. */
function useResettingForm(action: Action) {
  const [state, formAction] = useActionState(action, idleState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return { state, formAction, ref };
}

export function RelatedPersonForm({ action }: { action: Action }) {
  const { state, formAction, ref } = useResettingForm(action);
  const err = (f: string) => fieldErrors(state, f);
  return (
    <form ref={ref} action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField id="rp-role" label="Rol" required errors={err("role")}>
          <NativeSelect name="role" defaultValue="" required>
            <option value="">Seleccione…</option>
            {Object.entries(RELATED_ROLES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="rp-ptype" label="Tipo de persona" errors={err("personType")}>
          <NativeSelect name="personType" defaultValue="natural">
            <option value="natural">Natural</option>
            <option value="legal">Jurídica</option>
          </NativeSelect>
        </FormField>
        <FormField
          id="rp-name"
          label="Nombre completo o razón social"
          required
          errors={err("fullName")}
          className="lg:col-span-2"
        >
          <Input name="fullName" maxLength={200} required />
        </FormField>
        <FormField id="rp-dtype" label="Tipo de documento" errors={err("documentType")}>
          <Input name="documentType" maxLength={20} placeholder="DNI, RUC, pasaporte…" />
        </FormField>
        <FormField id="rp-dnum" label="Número de documento" errors={err("documentNumber")}>
          <Input name="documentNumber" maxLength={40} />
        </FormField>
        <FormField id="rp-country" label="País" errors={err("country")}>
          <NativeSelect name="country" defaultValue="">
            <option value="">—</option>
            {Object.entries(COUNTRIES).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="rp-pos" label="Cargo" errors={err("position")}>
          <Input name="position" maxLength={120} />
        </FormField>
        <FormField
          id="rp-pct"
          label="Participación (%)"
          hint="Obligatoria para accionistas y beneficiarios finales"
          errors={err("ownershipPercentage")}
        >
          <Input name="ownershipPercentage" inputMode="decimal" />
        </FormField>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="isPep" className="size-4" />
          Persona expuesta políticamente (PEP)
        </label>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Guardando…">Agregar persona</SubmitButton>
      </div>
    </form>
  );
}

export function EvaluationForm({ action, today }: { action: Action; today: string }) {
  const { state, formAction, ref } = useResettingForm(action);
  const err = (f: string) => fieldErrors(state, f);
  const nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  return (
    <form ref={ref} action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField id="ev-risk" label="Nivel de riesgo" required errors={err("riskLevel")}>
          <NativeSelect name="riskLevel" defaultValue="" required>
            <option value="">Seleccione…</option>
            <option value="low">Bajo</option>
            <option value="medium">Medio</option>
            <option value="high">Alto</option>
            <option value="critical">Crítico</option>
          </NativeSelect>
        </FormField>
        <FormField id="ev-date" label="Fecha de evaluación" required errors={err("evaluatedAt")}>
          <Input name="evaluatedAt" type="date" defaultValue={today} required />
        </FormField>
        <FormField id="ev-valid" label="Vigente hasta" required errors={err("validUntil")}>
          <Input name="validUntil" type="date" defaultValue={nextYear} required />
        </FormField>
        <FormField
          id="ev-summary"
          label="Resumen y hallazgos"
          errors={err("summary")}
          className="sm:col-span-3"
        >
          <Textarea name="summary" rows={3} maxLength={2000} />
        </FormField>
      </div>
      <p className="text-muted-foreground text-xs">
        Las evaluaciones no se modifican: registre una nueva para corregir o actualizar. La más
        reciente define el riesgo y la vigencia del tercero.
      </p>
      <div className="flex justify-end">
        <SubmitButton pendingText="Registrando…">Registrar evaluación</SubmitButton>
      </div>
    </form>
  );
}

export function ActionPlanForm({
  action,
  members,
  evaluations,
}: {
  action: Action;
  members: { id: string; name: string }[];
  evaluations: { id: string; label: string }[];
}) {
  const { state, formAction, ref } = useResettingForm(action);
  const err = (f: string) => fieldErrors(state, f);
  return (
    <form ref={ref} action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField
          id="ap-title"
          label="Acción"
          required
          errors={err("title")}
          className="lg:col-span-2"
        >
          <Input name="title" maxLength={200} required />
        </FormField>
        <FormField id="ap-owner" label="Responsable" errors={err("ownerMembershipId")}>
          <NativeSelect name="ownerMembershipId" defaultValue="">
            <option value="">—</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="ap-due" label="Fecha límite" errors={err("dueDate")}>
          <Input name="dueDate" type="date" />
        </FormField>
        <FormField id="ap-eval" label="Evaluación asociada" errors={err("evaluationId")}>
          <NativeSelect name="evaluationId" defaultValue="">
            <option value="">—</option>
            {evaluations.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          id="ap-desc"
          label="Descripción"
          errors={err("description")}
          className="sm:col-span-2 lg:col-span-3"
        >
          <Textarea name="description" rows={2} maxLength={2000} />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Guardando…">Agregar plan de acción</SubmitButton>
      </div>
    </form>
  );
}

export function DocumentUploadForm({ action }: { action: Action }) {
  const { state, formAction, ref } = useResettingForm(action);
  const err = (f: string) => fieldErrors(state, f);
  return (
    <form ref={ref} action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField id="doc-type" label="Tipo de documento" errors={err("docType")}>
          <NativeSelect name="docType" defaultValue="Otro">
            {DOCUMENT_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField
          id="doc-file"
          label="Archivo"
          required
          hint="PDF, imagen, Word o Excel · máx. 25 MB"
          errors={err("file")}
          className="sm:col-span-2"
        >
          <Input name="file" type="file" required accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx" />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Cargando…">Cargar documento</SubmitButton>
      </div>
    </form>
  );
}

export function StatusForm({
  action,
  current,
  allowed,
}: {
  action: Action;
  current: string;
  allowed: { value: string; label: string }[];
}) {
  const [state, formAction] = useActionState(action, idleState);
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <NativeSelect
        name="status"
        defaultValue={current}
        aria-label="Estado del tercero"
        className="w-44"
      >
        {allowed.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </NativeSelect>
      <SubmitButton variant="outline" pendingText="Guardando…">
        Cambiar estado
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

/** Botón de acción simple (eliminar, activar…) con resultado visible. */
export function ActionButton({
  action,
  label,
  pendingText = "Procesando…",
  variant = "outline",
}: {
  action: (prev: FormState) => Promise<FormState>;
  label: string;
  pendingText?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const [state, formAction] = useActionState(action, idleState);
  return (
    <form action={formAction} className="inline-flex flex-col gap-1">
      <SubmitButton size="sm" variant={variant} pendingText={pendingText}>
        {label}
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function PlanStatusForm({ action, current }: { action: Action; current: string }) {
  const [state, formAction] = useActionState(action, idleState);
  return (
    <form action={formAction} className="flex items-center gap-2">
      <NativeSelect
        name="status"
        defaultValue={current}
        aria-label="Estado del plan"
        className="w-36"
      >
        <option value="open">Abierto</option>
        <option value="in_progress">En curso</option>
        <option value="completed">Completado</option>
        <option value="cancelled">Cancelado</option>
      </NativeSelect>
      <SubmitButton size="sm" variant="outline" pendingText="…">
        Guardar
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function TypeForm({ action }: { action: Action }) {
  const { state, formAction, ref } = useResettingForm(action);
  const err = (f: string) => fieldErrors(state, f);
  return (
    <form ref={ref} action={formAction} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="ty-name" label="Nombre del tipo" required errors={err("name")}>
          <Input name="name" maxLength={80} required />
        </FormField>
        <FormField id="ty-desc" label="Descripción" errors={err("description")}>
          <Input name="description" maxLength={300} />
        </FormField>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Creando…">Crear tipo</SubmitButton>
      </div>
    </form>
  );
}
