"use client";

import { useActionState, useEffect, useRef } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { idleState } from "@/lib/action-result";
import { inviteMember } from "../actions";
import type { RoleOption } from "./member-row-actions";

export function InviteMemberForm({ slug, roles }: { slug: string; roles: RoleOption[] }) {
  const [state, action] = useActionState(inviteMember.bind(null, slug), idleState);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-4" noValidate>
      <FormMessage state={state} />
      <div className="grid gap-4 md:grid-cols-[1fr_1fr_14rem_auto] md:items-end">
        <FormField id="invite-email" label="Correo" required errors={fieldErrors(state, "email")}>
          <Input name="email" type="email" required />
        </FormField>
        <FormField id="invite-name" label="Nombre" errors={fieldErrors(state, "fullName")}>
          <Input name="fullName" />
        </FormField>
        <FormField id="invite-role" label="Rol" required errors={fieldErrors(state, "roleId")}>
          <NativeSelect name="roleId" defaultValue="">
            <option value="" disabled>
              Seleccione…
            </option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <SubmitButton pendingText="Enviando…">Invitar</SubmitButton>
      </div>
    </form>
  );
}
