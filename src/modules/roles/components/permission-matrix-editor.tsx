"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { idleState } from "@/lib/action-result";
import {
  ACTION_LABELS,
  ACTIONS,
  PERMISSION_MATRIX,
  PERMISSION_MODULE_LABELS,
  type PermissionAction,
  type PermissionModule,
} from "@/lib/auth/permissions";
import { createRole, updateRole } from "../actions";

interface Props {
  slug: string;
  role?: { id: string; name: string; description: string | null; permissions: string[] };
  /** Permisos que quien edita puede otorgar (los demás se muestran bloqueados). */
  grantable: string[];
}

export function PermissionMatrixEditor({ slug, role, grantable }: Props) {
  const [state, action] = useActionState(
    (role ? updateRole : createRole).bind(null, slug),
    idleState,
  );
  const selected = new Set(role?.permissions ?? []);
  const can = new Set(grantable);
  const modules = Object.keys(PERMISSION_MATRIX) as PermissionModule[];

  return (
    <form action={action} className="space-y-5" noValidate>
      <FormMessage state={state} />
      {role ? <input type="hidden" name="roleId" value={role.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          id="role-name"
          label="Nombre del rol"
          required
          errors={fieldErrors(state, "name")}
        >
          <Input name="name" defaultValue={role?.name ?? ""} required />
        </FormField>
        <FormField id="role-desc" label="Descripción" errors={fieldErrors(state, "description")}>
          <Textarea name="description" defaultValue={role?.description ?? ""} rows={2} />
        </FormField>
      </div>
      {fieldErrors(state, "permissions") ? (
        <p className="text-destructive text-sm font-medium">
          {fieldErrors(state, "permissions")?.join(" ")}
        </p>
      ) : null}
      <div className="bg-card overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Módulo</th>
              {ACTIONS.map((a) => (
                <th key={a} className="px-2 py-2 text-center text-xs font-medium">
                  {ACTION_LABELS[a]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {modules.map((module) => (
              <tr key={module} className="border-t">
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  {PERMISSION_MODULE_LABELS[module]}
                </th>
                {ACTIONS.map((a: PermissionAction) => {
                  const actions: readonly PermissionAction[] = PERMISSION_MATRIX[module];
                  if (!actions.includes(a)) {
                    return (
                      <td key={a} className="text-muted-foreground/40 px-2 py-2 text-center">
                        —
                      </td>
                    );
                  }
                  const key = `${module}.${a}`;
                  const allowed = can.has(key);
                  return (
                    <td key={a} className="px-2 py-2 text-center">
                      <input
                        type="checkbox"
                        name="permissions"
                        value={key}
                        defaultChecked={selected.has(key)}
                        disabled={!allowed && !selected.has(key)}
                        aria-label={`${PERMISSION_MODULE_LABELS[module]}: ${ACTION_LABELS[a]}`}
                        title={
                          allowed ? undefined : "No puede otorgar un permiso que usted no posee"
                        }
                        className="size-4 accent-[var(--primary)]"
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-muted-foreground text-xs">
        Un rol de empresa nunca incluye permisos de la plataforma ni permisos que usted no posea.
      </p>
      <div className="flex justify-end">
        <SubmitButton>{role ? "Guardar rol" : "Crear rol"}</SubmitButton>
      </div>
    </form>
  );
}
