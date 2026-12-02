"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { idleState, type FormState } from "@/lib/action-result";
import type { MemberListItem } from "../queries";
import { changeMemberRole, resendInvitation, setMemberStatus } from "../actions";

export interface RoleOption {
  id: string;
  name: string;
}

function useResultToast(state: FormState) {
  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message ?? "Cambios guardados.");
    else toast.error(state.error);
  }, [state]);
}

export function MemberRowActions({
  slug,
  member,
  roles,
}: {
  slug: string;
  member: MemberListItem;
  roles: RoleOption[];
}) {
  const [roleState, roleAction, rolePending] = useActionState(
    changeMemberRole.bind(null, slug),
    idleState,
  );
  const [statusState, statusAction, statusPending] = useActionState(
    setMemberStatus.bind(null, slug),
    idleState,
  );
  const [resendState, resendAction, resendPending] = useActionState(
    resendInvitation.bind(null, slug),
    idleState,
  );
  const roleForm = useRef<HTMLFormElement>(null);
  useResultToast(resendState);
  useResultToast(roleState);
  useResultToast(statusState);

  const nextStatus = member.status === "disabled" ? "active" : "disabled";

  return (
    <div className="flex items-center gap-2">
      <form ref={roleForm} action={roleAction}>
        <input type="hidden" name="membershipId" value={member.id} />
        <NativeSelect
          name="roleId"
          defaultValue={member.roleId}
          disabled={rolePending}
          aria-label={`Rol de ${member.email}`}
          className="h-8 w-44 text-xs"
          onChange={() => roleForm.current?.requestSubmit()}
        >
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </NativeSelect>
      </form>
      {member.status === "invited" ? (
        <form action={resendAction}>
          <input type="hidden" name="membershipId" value={member.id} />
          <Button type="submit" size="sm" variant="outline" disabled={resendPending}>
            Reenviar invitación
          </Button>
        </form>
      ) : null}
      <form action={statusAction}>
        <input type="hidden" name="membershipId" value={member.id} />
        <input type="hidden" name="status" value={nextStatus} />
        <Button
          type="submit"
          size="sm"
          variant={nextStatus === "disabled" ? "outline" : "secondary"}
          disabled={statusPending}
        >
          {nextStatus === "disabled" ? "Desactivar" : "Activar"}
        </Button>
      </form>
    </div>
  );
}
