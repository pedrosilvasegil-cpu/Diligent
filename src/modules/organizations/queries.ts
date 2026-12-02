import "server-only";
import { createClient } from "@/lib/supabase/server";

export interface OrgMetrics {
  membersTotal: number;
  membersActive: number;
  thirdParties: number;
  documents: number;
  storageBytes: number;
  enabledModules: number;
  lastActivityAt: string | null;
}

const EMPTY_METRICS: OrgMetrics = {
  membersTotal: 0,
  membersActive: 0,
  thirdParties: 0,
  documents: 0,
  storageBytes: 0,
  enabledModules: 0,
  lastActivityAt: null,
};

/** Indicadores operativos agregados por empresa (solo conteos, sin contenido; ver platform_org_metrics). */
export async function getOrganizationMetrics(): Promise<Map<string, OrgMetrics>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_org_metrics");
  if (error) throw error;
  return new Map(
    (data ?? []).map((m) => [
      m.organization_id,
      {
        membersTotal: Number(m.members_total),
        membersActive: Number(m.members_active),
        thirdParties: Number(m.third_parties),
        documents: Number(m.documents),
        storageBytes: Number(m.storage_bytes),
        enabledModules: Number(m.enabled_modules),
        lastActivityAt: m.last_activity_at,
      },
    ]),
  );
}

/** Organizaciones con límites e indicadores operativos (panel de superadministrador). */
export async function listOrganizations() {
  const supabase = await createClient();
  const [{ data, error }, metrics] = await Promise.all([
    supabase
      .from("organizations")
      .select(
        "id, name, slug, legal_name, country, status, max_users, max_storage_mb, primary_admin_id, suspended_at, created_at, primary_admin:profiles!organizations_primary_admin_id_fkey(email, full_name)",
      )
      .order("created_at", { ascending: false }),
    getOrganizationMetrics(),
  ]);
  if (error) throw error;
  return (data ?? []).map(({ primary_admin, ...org }) => ({
    ...org,
    primaryAdmin: primary_admin?.full_name ?? primary_admin?.email ?? null,
    metrics: metrics.get(org.id) ?? EMPTY_METRICS,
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

/** Catálogo global con el número de empresas que tiene activo cada módulo (superadministrador). */
export async function listModuleCatalog() {
  const supabase = await createClient();
  const [{ data: modules, error: e1 }, { data: active, error: e2 }, { data: allow }] =
    await Promise.all([
      supabase.from("modules").select("*").order("sort_order"),
      supabase.from("organization_modules").select("module_key").eq("enabled", true),
      supabase.rpc("modules_allow_in_development"),
    ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const counts = new Map<string, number>();
  for (const row of active ?? []) counts.set(row.module_key, (counts.get(row.module_key) ?? 0) + 1);
  return {
    allowInDevelopment: allow === true,
    modules: (modules ?? []).map((m) => ({ ...m, organizations: counts.get(m.key) ?? 0 })),
  };
}

export interface PlatformDashboard {
  organizations: number;
  activeOrganizations: number;
  suspendedOrganizations: number;
  users: number;
  activeUsers: number;
  enabledModules: number;
  modules: { key: string; name: string; organizations: number }[];
  documents: number;
  storageBytes: number;
}

/** Indicadores globales de la plataforma (función SECURITY DEFINER solo para superadministradores). */
export async function getPlatformDashboard(): Promise<PlatformDashboard> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_dashboard");
  if (error) throw error;
  const d = data as Record<string, unknown>;
  const n = (key: string) => Number(d[key] ?? 0);
  return {
    organizations: n("organizations"),
    activeOrganizations: n("active_organizations"),
    suspendedOrganizations: n("suspended_organizations"),
    users: n("users"),
    activeUsers: n("active_users"),
    enabledModules: n("enabled_modules"),
    modules: ((d.modules as PlatformDashboard["modules"]) ?? []).map((m) => ({
      ...m,
      organizations: Number(m.organizations),
    })),
    documents: n("documents"),
    storageBytes: n("storage_bytes"),
  };
}

/** URL firmada (1 h) del logo de la empresa; el bucket es privado. Solo la genera el servidor. */
export async function getOrganizationLogoUrl(logoPath: string | null): Promise<string | null> {
  if (!logoPath) return null;
  const supabase = await createClient();
  const { data } = await supabase.storage.from("org-logos").createSignedUrl(logoPath, 3600);
  return data?.signedUrl ?? null;
}
