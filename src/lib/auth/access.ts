import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { createClient, type ServerSupabaseClient } from "@/lib/supabase/server";
import { requireUser } from "./user";

const accessStateSchema = z.object({
  status: z.enum(["invited", "active", "blocked", "inactive"]).nullable().default(null),
  has_mfa: z.boolean().default(false),
  aal: z.enum(["aal1", "aal2"]).default("aal1"),
  is_platform_admin: z.boolean().default(false),
  mfa_required: z.boolean().default(false),
});

export interface AccessState {
  status: "invited" | "active" | "blocked" | "inactive" | null;
  hasMfa: boolean;
  aal: "aal1" | "aal2";
  isPlatformAdmin: boolean;
  mfaRequired: boolean;
}

/** Lee el estado con un cliente ya autenticado (p. ej. justo después de iniciar sesión). */
export async function fetchAccessState(supabase: ServerSupabaseClient): Promise<AccessState> {
  const { data } = await supabase.rpc("account_security_state");
  const parsed = accessStateSchema.parse(data ?? {});
  return {
    status: parsed.status,
    hasMfa: parsed.has_mfa,
    aal: parsed.aal,
    isPlatformAdmin: parsed.is_platform_admin,
    mfaRequired: parsed.mfa_required,
  };
}

/** Estado de cuenta y MFA del usuario actual (función de base de datos, memorizada por petición). */
export const getAccessState = cache(async (): Promise<AccessState> =>
  fetchAccessState(await createClient()),
);

/**
 * Exige un usuario con sesión, cuenta activa y, si su rol u organización lo
 * requieren, MFA configurado. Complementa a RLS, que aplica las mismas reglas
 * en la base de datos.
 */
export async function requireAccess(options: { allowMfaEnrollment?: boolean } = {}) {
  const user = await requireUser();
  const state = await getAccessState();

  if (state.status !== "active") redirect("/acceso-denegado");
  if (state.mfaRequired && !state.hasMfa && !options.allowMfaEnrollment) {
    redirect("/cuenta/seguridad?mfa=obligatorio");
  }
  return { user, state };
}
