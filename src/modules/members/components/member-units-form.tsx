"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { idleState } from "@/lib/action-result";
import { setMemberBusinessUnits } from "../actions";

export function MemberUnitsForm({
  slug,
  membershipId,
  units,
  selected,
  disabled,
}: {
  slug: string;
  membershipId: string;
  units: { id: string; name: string; is_active?: boolean }[];
  selected: string[];
  disabled?: boolean;
}) {
  const [state, action] = useActionState(setMemberBusinessUnits.bind(null, slug), idleState);
  if (units.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        La empresa aún no tiene unidades de negocio. Créelas en «Unidades y áreas».
      </p>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <FormMessage state={state} />
      <input type="hidden" name="membershipId" value={membershipId} />
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {units.map((u) => (
          <label key={u.id} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="businessUnitIds"
              value={u.id}
              defaultChecked={selected.includes(u.id)}
              disabled={disabled}
              className="size-4 accent-[var(--primary)]"
            />
            {u.name}
          </label>
        ))}
      </div>
      {disabled ? null : (
        <div className="flex justify-end">
          <SubmitButton>Guardar unidades</SubmitButton>
        </div>
      )}
    </form>
  );
}
