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
  const { data: links, error: linksError } = await supabase
    .from("membership_business_units")
    .select("membership_id, business_unit_id")
    .eq("organization_id", organizationId);
  if (linksError) throw linksError;
  const { data: units, error: unitsError } = await supabase
    .from("business_units")
    .select("id, name")
    .eq("organization_id", organizationId);
  if (unitsError) throw unitsError;
  const unitName = new Map((units ?? []).map((u) => [u.id, u.name]));
  const unitsByMembership = new Map<string, string[]>();
  for (const link of links ?? []) {
    const name = unitName.get(link.business_unit_id);
    if (name)
      unitsByMembership.set(link.membership_id, [
        ...(unitsByMembership.get(link.membership_id) ?? []),
        name,
      ]);
  }
  return (data ?? []).map((m) => ({
    units: unitsByMembership.get(m.id) ?? [],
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
    .eq("assignable", true)
    .order("sort_order");
  if (error) throw error;
  return data ?? [];
}

/** Un usuario de la empresa. Filtra por organización: un ID de otra empresa no devuelve nada. */
export async function getMember(organizationId: string, membershipId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("memberships")
    .select(
      "id, status, created_at, user_id, role_id, profile:profiles!memberships_user_id_fkey(email, full_name, status), role:roles!inner(id, key, name)",
    )
    .eq("organization_id", organizationId)
    .eq("id", membershipId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    userId: data.user_id,
    status: data.status,
    createdAt: data.created_at,
    email: data.profile?.email ?? "",
    fullName: data.profile?.full_name ?? null,
    roleId: data.role.id,
    roleName: data.role.name,
  };
}
