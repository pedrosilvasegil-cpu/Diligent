import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Eventos de autenticación del propio usuario (RLS limita a user_id = auth.uid()). */
export async function listMyAuthEvents(userId: string, limit = 50) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("auth_events")
    .select("id, event_type, success, ip, created_at, metadata")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

export type MyAuthEvent = Awaited<ReturnType<typeof listMyAuthEvents>>[number];

/** Eventos de todos los usuarios (solo superadministrador). */
export async function listAuthEvents(limit = 500) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("auth_events")
    .select(
      "id, event_type, success, ip, created_at, email, metadata, user:profiles!auth_events_user_id_fkey(email, full_name)",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((event) => ({
    id: event.id,
    type: event.event_type,
    success: event.success,
    ip: event.ip,
    createdAt: event.created_at,
    account: event.user?.email ?? event.email ?? "—",
    metadata: event.metadata,
  }));
}

export type AuthEventItem = Awaited<ReturnType<typeof listAuthEvents>>[number];

/** Cuentas de usuario con su estado (solo superadministrador). */
export async function listAccounts() {
  const supabase = await createClient();
  const [{ data, error }, { data: admins }] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, email, full_name, status, created_at, memberships:memberships!memberships_user_id_fkey(count)",
      )
      .order("created_at", { ascending: false }),
    supabase.from("platform_admins").select("user_id"),
  ]);
  if (error) throw error;
  const adminIds = new Set((admins ?? []).map((a) => a.user_id));
  return (data ?? []).map((p) => ({
    id: p.id,
    email: p.email,
    fullName: p.full_name,
    status: p.status,
    createdAt: p.created_at,
    organizations: p.memberships[0]?.count ?? 0,
    isPlatformAdmin: adminIds.has(p.id),
  }));
}

export type AccountItem = Awaited<ReturnType<typeof listAccounts>>[number];
