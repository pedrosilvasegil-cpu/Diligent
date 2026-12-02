import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getPublicEnv, getServerEnv } from "@/lib/env";
import type { Database } from "@/types/database";

/**
 * Cliente con service role: OMITE RLS.
 *
 * Reglas de uso (ver SECURITY.md):
 * 1. Solo en el servidor y después de verificar la autorización del usuario.
 * 2. Solo para operaciones que RLS no puede cubrir (Auth Admin: invitar usuarios).
 * 3. Nunca para leer o escribir datos de negocio en nombre de un usuario.
 */
export function createAdminClient() {
  const { NEXT_PUBLIC_SUPABASE_URL } = getPublicEnv();
  const { SUPABASE_SERVICE_ROLE_KEY } = getServerEnv();
  return createClient<Database>(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
