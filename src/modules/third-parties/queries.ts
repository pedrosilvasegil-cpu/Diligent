import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function listThirdParties(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("third_parties")
    .select("id, name, tax_id, country, category, status, risk_level, created_at")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export type ThirdPartyListItem = Awaited<ReturnType<typeof listThirdParties>>[number];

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
