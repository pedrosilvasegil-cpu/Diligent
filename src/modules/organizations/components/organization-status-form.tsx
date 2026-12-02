"use client";

import { useActionState } from "react";
import { FormField } from "@/components/forms/form-field";
import { fieldErrors, FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { idleState } from "@/lib/action-result";
import type { Enums } from "@/types/database";
import { setOrganizationStatus } from "../actions";

export function OrganizationStatusForm({
  organizationId,
  status,
}: {
  organizationId: string;
  status: Enums<"organization_status">;
}) {
  const [state, action] = useActionState(setOrganizationStatus, idleState);
  const next = status === "active" ? "suspended" : "active";
  return (
    <form action={action} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="status" value={next} />
      {next === "suspended" ? (
        <FormField
          id="reason"
          label="Motivo de la suspensión"
          required
          hint="Queda registrado en la auditoría. Los datos se conservan."
          errors={fieldErrors(state, "reason")}
        >
          <Textarea name="reason" rows={2} maxLength={500} />
        </FormField>
      ) : null}
      <SubmitButton
        variant={next === "suspended" ? "destructive" : "default"}
        pendingText="Aplicando…"
      >
        {next === "suspended" ? "Suspender organización" : "Reactivar organización"}
      </SubmitButton>
    </form>
  );
}
