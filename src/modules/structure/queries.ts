import "server-only";
import { createClient } from "@/lib/supabase/server";

export async function listBusinessUnits(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_units")
    .select("id, name, code, description, is_active, created_at")
    .eq("organization_id", organizationId)
    .order("name");
  if (error) throw error;
  return data ?? [];
}

export type BusinessUnitItem = Awaited<ReturnType<typeof listBusinessUnits>>[number];

export async function listAreas(organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("areas")
    .select("id, kind, name, code, description, business_unit_id, parent_id, is_active")
    .eq("organization_id", organizationId)
    .order("kind")
    .order("name");
  if (error) throw error;
  return data ?? [];
}

export type AreaItem = Awaited<ReturnType<typeof listAreas>>[number];

/** Unidades asociadas a cada membresía de la empresa. */
export async function listMembershipUnits(organizationId: string, membershipId?: string) {
  const supabase = await createClient();
  let query = supabase
    .from("membership_business_units")
    .select("membership_id, business_unit_id")
    .eq("organization_id", organizationId);
  if (membershipId) query = query.eq("membership_id", membershipId);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}
