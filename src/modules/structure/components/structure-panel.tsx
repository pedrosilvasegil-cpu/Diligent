"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { idleState, type FormState } from "@/lib/action-result";
import {
  createArea,
  createBusinessUnit,
  deleteStructureItem,
  setStructureActive,
  updateArea,
  updateBusinessUnit,
} from "../actions";
import type { AreaItem, BusinessUnitItem } from "../queries";

export interface StructurePermissions {
  create: boolean;
  edit: boolean;
  delete: boolean;
}

function useResultToast(state: FormState) {
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message ?? "Cambios guardados.");
    else toast.error(state.error);
  }, [state]);
}

function UnitForm({
  slug,
  unit,
  onDone,
}: {
  slug: string;
  unit?: BusinessUnitItem;
  onDone?: () => void;
}) {
  const [state, action] = useActionState(
    (unit ? updateBusinessUnit : createBusinessUnit).bind(null, slug),
    idleState,
  );
  useEffect(() => {
    if (state?.ok) onDone?.();
  }, [state, onDone]);
  const key = unit?.id ?? "new-unit";
  return (
    <form action={action} className="space-y-3" noValidate key={state?.ok ? "ok" : "form"}>
      <FormMessage state={state} />
      {unit ? <input type="hidden" name="id" value={unit.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <FormField id={`${key}-name`} label="Nombre" required errors={fieldErrors(state, "name")}>
          <Input name="name" defaultValue={unit?.name ?? ""} required />
        </FormField>
        <FormField id={`${key}-code`} label="Código" errors={fieldErrors(state, "code")}>
          <Input name="code" defaultValue={unit?.code ?? ""} />
        </FormField>
      </div>
      <FormField id={`${key}-desc`} label="Descripción" errors={fieldErrors(state, "description")}>
        <Textarea name="description" defaultValue={unit?.description ?? ""} rows={2} />
      </FormField>
      <div className="flex justify-end gap-2">
        {unit ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancelar
          </Button>
        ) : null}
        <SubmitButton>{unit ? "Guardar" : "Crear unidad"}</SubmitButton>
      </div>
    </form>
  );
}

function AreaForm({
  slug,
  units,
  areas,
  area,
  onDone,
}: {
  slug: string;
  units: BusinessUnitItem[];
  areas: AreaItem[];
  area?: AreaItem;
  onDone?: () => void;
}) {
  const [state, action] = useActionState(
    (area ? updateArea : createArea).bind(null, slug),
    idleState,
  );
  const [kind, setKind] = useState<string>(area?.kind ?? "area");
  useEffect(() => {
    if (state?.ok) onDone?.();
  }, [state, onDone]);
  const key = area?.id ?? "new-area";
  return (
    <form action={action} className="space-y-3" noValidate key={state?.ok ? "ok" : "form"}>
      <FormMessage state={state} />
      {area ? <input type="hidden" name="id" value={area.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id={`${key}-kind`} label="Tipo" required errors={fieldErrors(state, "kind")}>
          <NativeSelect name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="area">Área</option>
            <option value="department">Departamento</option>
          </NativeSelect>
        </FormField>
        <FormField id={`${key}-name`} label="Nombre" required errors={fieldErrors(state, "name")}>
          <Input name="name" defaultValue={area?.name ?? ""} required />
        </FormField>
        <FormField
          id={`${key}-unit`}
          label="Unidad de negocio"
          errors={fieldErrors(state, "businessUnitId")}
        >
          <NativeSelect name="businessUnitId" defaultValue={area?.business_unit_id ?? ""}>
            <option value="">Sin unidad</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        {kind === "department" ? (
          <FormField
            id={`${key}-parent`}
            label="Área a la que pertenece"
            errors={fieldErrors(state, "parentId")}
          >
            <NativeSelect name="parentId" defaultValue={area?.parent_id ?? ""}>
              <option value="">Sin área</option>
              {areas
                .filter((a) => a.kind === "area" && a.id !== area?.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </NativeSelect>
          </FormField>
        ) : null}
        <FormField id={`${key}-code`} label="Código" errors={fieldErrors(state, "code")}>
          <Input name="code" defaultValue={area?.code ?? ""} />
        </FormField>
      </div>
      <div className="flex justify-end gap-2">
        {area ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancelar
          </Button>
        ) : null}
        <SubmitButton>{area ? "Guardar" : "Crear"}</SubmitButton>
      </div>
    </form>
  );
}

function RowButtons({
  slug,
  entity,
  id,
  active,
  can,
  onEdit,
}: {
  slug: string;
  entity: "business_unit" | "area";
  id: string;
  active: boolean;
  can: StructurePermissions;
  onEdit: () => void;
}) {
  const [activeState, activeAction, activePending] = useActionState(
    setStructureActive.bind(null, slug),
    idleState,
  );
  const [delState, delAction, delPending] = useActionState(
    deleteStructureItem.bind(null, slug),
    idleState,
  );
  const [confirming, setConfirming] = useState(false);
  useResultToast(activeState);
  useResultToast(delState);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {can.edit ? (
        <>
          <Button size="sm" variant="outline" type="button" onClick={onEdit}>
            Editar
          </Button>
          <form action={activeAction}>
            <input type="hidden" name="entity" value={entity} />
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="active" value={active ? "false" : "true"} />
            <Button size="sm" variant="outline" disabled={activePending}>
              {active ? "Desactivar" : "Activar"}
            </Button>
          </form>
        </>
      ) : null}
      {can.delete ? (
        confirming ? (
          <form action={delAction} className="flex gap-1">
            <input type="hidden" name="entity" value={entity} />
            <input type="hidden" name="id" value={id} />
            <Button size="sm" variant="destructive" disabled={delPending}>
              Confirmar
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setConfirming(false)}>
              No
            </Button>
          </form>
        ) : (
          <Button size="sm" variant="ghost" type="button" onClick={() => setConfirming(true)}>
            Eliminar
          </Button>
        )
      ) : null}
    </div>
  );
}

export function StructurePanel({
  slug,
  units,
  areas,
  can,
}: {
  slug: string;
  units: BusinessUnitItem[];
  areas: AreaItem[];
  can: StructurePermissions;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const unitName = new Map(units.map((u) => [u.id, u.name]));
  const areaName = new Map(areas.map((a) => [a.id, a.name]));

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <section className="bg-card space-y-4 rounded-lg border p-5">
        <h2 className="text-navy-900 text-base font-semibold">Unidades de negocio</h2>
        {can.create ? <UnitForm slug={slug} /> : null}
        <ul className="divide-y">
          {units.length === 0 ? (
            <li className="text-muted-foreground py-3 text-sm">Aún no hay unidades de negocio.</li>
          ) : null}
          {units.map((u) => (
            <li key={u.id} className="space-y-2 py-3">
              {editing === u.id ? (
                <UnitForm slug={slug} unit={u} onDone={() => setEditing(null)} />
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {u.name}{" "}
                      {u.code ? (
                        <span className="text-muted-foreground text-xs">({u.code})</span>
                      ) : null}
                      {!u.is_active ? <Badge variant="secondary">Inactiva</Badge> : null}
                    </p>
                    {u.description ? (
                      <p className="text-muted-foreground text-sm">{u.description}</p>
                    ) : null}
                  </div>
                  <RowButtons
                    slug={slug}
                    entity="business_unit"
                    id={u.id}
                    active={u.is_active}
                    can={can}
                    onEdit={() => setEditing(u.id)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="bg-card space-y-4 rounded-lg border p-5">
        <h2 className="text-navy-900 text-base font-semibold">Áreas y departamentos</h2>
        {can.create ? <AreaForm slug={slug} units={units} areas={areas} /> : null}
        <ul className="divide-y">
          {areas.length === 0 ? (
            <li className="text-muted-foreground py-3 text-sm">
              Aún no hay áreas ni departamentos.
            </li>
          ) : null}
          {areas.map((a) => (
            <li key={a.id} className="space-y-2 py-3">
              {editing === a.id ? (
                <AreaForm
                  slug={slug}
                  units={units}
                  areas={areas}
                  area={a}
                  onDone={() => setEditing(null)}
                />
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {a.name}{" "}
                      <Badge variant={a.kind === "area" ? "default" : "outline"}>
                        {a.kind === "area" ? "Área" : "Departamento"}
                      </Badge>{" "}
                      {!a.is_active ? <Badge variant="secondary">Inactivo</Badge> : null}
                    </p>
                    <p className="text-muted-foreground text-sm">
                      {[
                        a.business_unit_id ? unitName.get(a.business_unit_id) : null,
                        a.parent_id ? `Área: ${areaName.get(a.parent_id) ?? "—"}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Sin unidad asignada"}
                    </p>
                  </div>
                  <RowButtons
                    slug={slug}
                    entity="area"
                    id={a.id}
                    active={a.is_active}
                    can={can}
                    onEdit={() => setEditing(a.id)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
