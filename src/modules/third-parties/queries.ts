import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ExportRow } from "./excel";
import { PAGE_SIZE, type ThirdPartyFilters } from "./schemas";

const LIST_COLUMNS =
  "id, name, trade_name, tax_id, tax_id_type, country, person_type, type_id, status, risk_level, business_unit_id, requesting_area_id, owner_membership_id, last_due_diligence_at, due_diligence_valid_until, economic_activity, address, city, contact_name, contact_email, contact_phone, created_at";

interface FilterBuilder {
  eq: (column: string, value: string) => FilterBuilder;
  or: (filters: string) => FilterBuilder;
  gte: (column: string, value: string) => FilterBuilder;
  lt: (column: string, value: string) => FilterBuilder;
  is: (column: string, value: null) => FilterBuilder;
}

/** Aplica los filtros del listado. Todos los valores ya fueron validados con Zod. */
function applyFilters<T>(query: T, f: ThirdPartyFilters): T {
  let q = query as unknown as FilterBuilder;
  if (f.q) {
    // Se quitan los caracteres con significado en la sintaxis de filtros de PostgREST.
    const term = f.q.replace(/[,()%*\\]/g, " ").trim();
    if (term) {
      q = q.or(`name.ilike.%${term}%,trade_name.ilike.%${term}%,tax_id.ilike.%${term}%`);
    }
  }
  if (f.type) q = q.eq("type_id", f.type);
  if (f.status) q = q.eq("status", f.status);
  if (f.risk) q = q.eq("risk_level", f.risk);
  if (f.country) q = q.eq("country", f.country);
  if (f.unit) q = q.eq("business_unit_id", f.unit);
  if (f.area) q = q.eq("requesting_area_id", f.area);
  if (f.owner) q = q.eq("owner_membership_id", f.owner);
  if (f.person) q = q.eq("person_type", f.person);
  const today = new Date().toISOString().slice(0, 10);
  if (f.dd === "valid") q = q.gte("due_diligence_valid_until", today);
  if (f.dd === "expired") q = q.lt("due_diligence_valid_until", today);
  if (f.dd === "none") q = q.is("due_diligence_valid_until", null);
  return q as unknown as T;
}

/** Listas auxiliares de la empresa para formularios, filtros e importación. */
export async function getThirdPartyLookups(organizationId: string) {
  const supabase = await createClient();
  const [types, units, areas, members] = await Promise.all([
    supabase
      .from("third_party_types")
      .select("id, key, name, description, is_system, is_active")
      .eq("organization_id", organizationId)
      .order("is_system", { ascending: false })
      .order("name"),
    supabase
      .from("business_units")
      .select("id, name, is_active")
      .eq("organization_id", organizationId)
      .order("name"),
    supabase
      .from("areas")
      .select("id, name, is_active")
      .eq("organization_id", organizationId)
      .order("name"),
    supabase
      .from("memberships")
      .select("id, profile:profiles!memberships_user_id_fkey(email, full_name)")
      .eq("organization_id", organizationId)
      .eq("status", "active"),
  ]);
  for (const r of [types, units, areas, members]) if (r.error) throw r.error;
  return {
    types: (types.data ?? []).map((t) => ({
      id: t.id,
      key: t.key,
      name: t.name,
      description: t.description,
      isSystem: t.is_system,
      isActive: t.is_active,
    })),
    units: (units.data ?? []).map((u) => ({ id: u.id, name: u.name, isActive: u.is_active })),
    areas: (areas.data ?? []).map((a) => ({ id: a.id, name: a.name, isActive: a.is_active })),
    members: (members.data ?? []).map((m) => ({
      id: m.id,
      email: m.profile?.email ?? "",
      name: m.profile?.full_name ?? m.profile?.email ?? "",
    })),
  };
}
export type ThirdPartyLookups = Awaited<ReturnType<typeof getThirdPartyLookups>>;

export async function listThirdPartiesPage(organizationId: string, filters: ThirdPartyFilters) {
  const supabase = await createClient();
  const from = (filters.page - 1) * PAGE_SIZE;
  const query = applyFilters(
    supabase
      .from("third_parties")
      .select(LIST_COLUMNS, { count: "exact" })
      .eq("organization_id", organizationId),
    filters,
  )
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  const { data, count, error } = await query;
  if (error) throw error;
  return { rows: data ?? [], total: count ?? 0, pageSize: PAGE_SIZE };
}
export type ThirdPartyListItem = Awaited<ReturnType<typeof listThirdPartiesPage>>["rows"][number];

export const EXPORT_LIMIT = 10000;

/** Filas de exportación (respeta los filtros y el aislamiento por empresa). */
export async function listThirdPartiesForExport(
  organizationId: string,
  filters: ThirdPartyFilters,
  lookups: ThirdPartyLookups,
): Promise<ExportRow[]> {
  const supabase = await createClient();
  const { data, error } = await applyFilters(
    supabase.from("third_parties").select(LIST_COLUMNS).eq("organization_id", organizationId),
    filters,
  )
    .order("name")
    .limit(EXPORT_LIMIT);
  if (error) throw error;
  const type = new Map(lookups.types.map((t) => [t.id, t.name]));
  const unit = new Map(lookups.units.map((u) => [u.id, u.name]));
  const area = new Map(lookups.areas.map((a) => [a.id, a.name]));
  const owner = new Map(lookups.members.map((m) => [m.id, m.email]));
  return (data ?? []).map((t) => ({
    name: t.name,
    tradeName: t.trade_name,
    personType: t.person_type === "natural" ? "Natural" : "Jurídica",
    type: type.get(t.type_id) ?? "",
    country: t.country,
    taxIdType: t.tax_id_type,
    taxId: t.tax_id,
    economicActivity: t.economic_activity,
    address: t.address,
    city: t.city,
    contactName: t.contact_name,
    contactEmail: t.contact_email,
    contactPhone: t.contact_phone,
    businessUnit: t.business_unit_id ? (unit.get(t.business_unit_id) ?? null) : null,
    area: t.requesting_area_id ? (area.get(t.requesting_area_id) ?? null) : null,
    owner: t.owner_membership_id ? (owner.get(t.owner_membership_id) ?? null) : null,
    status: t.status,
    risk: t.risk_level,
    lastDueDiligence: t.last_due_diligence_at,
    validUntil: t.due_diligence_valid_until,
  }));
}

/** Terceros existentes de LA empresa, para detectar duplicados al importar. */
export async function listExistingForDuplicates(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_parties")
    .select("tax_id, country, name")
    .eq("organization_id", organizationId)
    .limit(50000);
  if (error) throw error;
  return (data ?? []).map((t) => ({ taxId: t.tax_id, country: t.country, name: t.name }));
}

export async function getThirdParty(organizationId: string, id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_parties")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function listRelatedPeople(organizationId: string, thirdPartyId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_party_related_people")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("third_party_id", thirdPartyId)
    .order("role")
    .order("full_name");
  if (error) throw error;
  return data ?? [];
}

export async function listEvaluations(organizationId: string, thirdPartyId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_party_evaluations")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("third_party_id", thirdPartyId)
    .order("evaluated_at", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listActionPlans(organizationId: string, thirdPartyId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_party_action_plans")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("third_party_id", thirdPartyId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listThirdPartyDocuments(organizationId: string, thirdPartyId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("documents")
    .select("id, file_name, mime_type, size_bytes, doc_type, created_at, storage_path")
    .eq("organization_id", organizationId)
    .eq("third_party_id", thirdPartyId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function getThirdPartyHistory(thirdPartyId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("third_party_history", {
    p_third_party: thirdPartyId,
  });
  if (error) throw error;
  return data ?? [];
}

export async function getOrganizationStats(organizationId: string) {
  const supabase = await createClient();
  const count = (q: PromiseLike<{ count: number | null }>) => q.then((r) => r.count ?? 0);
  const [thirdParties, inReview, members, documents] = await Promise.all([
    count(
      supabase
        .from("third_parties")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId),
    ),
    count(
      supabase
        .from("third_parties")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("status", "in_review"),
    ),
    count(
      supabase
        .from("memberships")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("status", "active"),
    ),
    count(
      supabase
        .from("documents")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId),
    ),
  ]);
  return { thirdParties, inReview, members, documents };
}

/** Portal externo: terceros vinculados al usuario y sus documentos. */
export async function listPortalThirdParties(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_party_users")
    .select(
      "third_party:third_parties!inner(id, name, status, organization_id, created_at, documents(count))",
    )
    .eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map(({ third_party }) => ({
    id: third_party.id,
    name: third_party.name,
    status: third_party.status,
    createdAt: third_party.created_at,
    documentCount: third_party.documents[0]?.count ?? 0,
  }));
}
