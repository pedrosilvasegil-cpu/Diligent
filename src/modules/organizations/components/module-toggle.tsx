"use client";

import { useActionState, useRef } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { Switch } from "@/components/ui/switch";
import { idleState } from "@/lib/action-result";
import { setOrganizationModule } from "../actions";

export function ModuleToggle({
  organizationId,
  moduleKey,
  enabled,
  disabled,
}: {
  organizationId: string;
  moduleKey: string;
  enabled: boolean;
  disabled?: boolean;
}) {
  const [state, action, pending] = useActionState(setOrganizationModule, idleState);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <form ref={formRef} action={action} className="flex flex-col items-end gap-2">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="moduleKey" value={moduleKey} />
      <input type="hidden" name="enabled" value={String(!enabled)} />
      <Switch
        checked={enabled}
        disabled={disabled || pending}
        onCheckedChange={() => formRef.current?.requestSubmit()}
        aria-label={enabled ? "Desactivar módulo" : "Activar módulo"}
      />
      <FormMessage state={state} />
    </form>
  );
}
