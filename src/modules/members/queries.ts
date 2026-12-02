import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function listMembers(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select(
      "id, status, created_at, user_id, role_id, profile:profiles!memberships_user_id_fkey(email, full_name, status), role:roles!inner(id, key, name)",
    )
    .eq("organization_id", organizationId)
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((m) => ({
    id: m.id,
    userId: m.user_id,
    status: m.status,
    createdAt: m.created_at,
    email: m.profile?.email ?? "",
    fullName: m.profile?.full_name ?? null,
    accountStatus: m.profile?.status ?? "active",
    roleId: m.role.id,
    roleKey: m.role.key,
    roleName: m.role.name,
  }));
}

export type MemberListItem = Awaited<ReturnType<typeof listMembers>>[number];

export async function listRoles(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("roles")
    .select("id, key, name, description, permissions, is_system")
    .eq("organization_id", organizationId)
    .order("is_system", { ascending: false })
    .order("created_at");
  if (error) throw error;
  return data ?? [];
}

export async function listPermissionCatalog() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("permissions")
    .select("key, description")
    .order("key");
  if (error) throw error;
  return data ?? [];
}
