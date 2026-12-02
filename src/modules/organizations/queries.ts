import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Organizaciones con número de usuarios (panel de superadministrador; RLS limita el alcance). */
export async function listOrganizations() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .select("id, name, slug, legal_name, country, status, created_at, memberships(count)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(({ memberships, ...org }) => ({
    ...org,
    memberCount: memberships[0]?.count ?? 0,
  }));
}

export type OrganizationListItem = Awaited<ReturnType<typeof listOrganizations>>[number];

export async function getOrganizationById(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organizations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getOrganizationSettings(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_settings")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Catálogo de módulos con su estado para la organización. */
export async function listOrganizationModules(organizationId: string) {
  const supabase = await createClient();
  const [{ data: modules, error: e1 }, { data: enabled, error: e2 }] = await Promise.all([
    supabase.from("modules").select("*").order("sort_order"),
    supabase
      .from("organization_modules")
      .select("module_key, enabled")
      .eq("organization_id", organizationId),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const state = new Map((enabled ?? []).map((m) => [m.module_key, m.enabled]));
  return (modules ?? []).map((m) => ({ ...m, enabled: state.get(m.key) ?? false }));
}

export async function getPlatformStats() {
  const supabase = await createClient();
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const [organizations, activeOrganizations, users, thirdParties] = await Promise.all([
    count(supabase.from("organizations").select("id", { count: "exact", head: true })),
    count(
      supabase
        .from("organizations")
        .select("id", { count: "exact", head: true })
        .eq("status", "active"),
    ),
    count(supabase.from("profiles").select("id", { count: "exact", head: true })),
    count(supabase.from("third_parties").select("id", { count: "exact", head: true })),
  ]);
  return { organizations, activeOrganizations, users, thirdParties };
}
