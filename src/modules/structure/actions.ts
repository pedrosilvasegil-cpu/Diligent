"use server";

import { revalidatePath } from "next/cache";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertPermission, getOrgContext } from "@/lib/auth/session";
import { NotFoundError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import {
  areaSchema,
  businessUnitSchema,
  structureActiveSchema,
  structureTargetSchema,
  updateAreaSchema,
  updateBusinessUnitSchema,
} from "./schemas";

const path = (slug: string) => `/empresa/${slug}/estructura`;

export async function createBusinessUnit(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "structure.createUnit",
    businessUnitSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "org_structure.create");
      const supabase = await createClient();
      const { error } = await supabase.from("business_units").insert({
        organization_id: ctx.organization.id,
        name: input.name,
        code: input.code ?? null,
        description: input.description ?? null,
      });
      if (error) throw error;
      revalidatePath(path(slug));
    },
    "Unidad de negocio creada.",
  );
}

export async function updateBusinessUnit(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "structure.updateUnit",
    updateBusinessUnitSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "org_structure.edit");
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("business_units")
        .update({
          name: input.name,
          code: input.code ?? null,
          description: input.description ?? null,
        })
        .eq("id", input.id)
        .eq("organization_id", ctx.organization.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError("La unidad de negocio no existe.");
      revalidatePath(path(slug));
    },
    "Unidad de negocio actualizada.",
  );
}

export async function createArea(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "structure.createArea",
    areaSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "org_structure.create");
      const supabase = await createClient();
      const { error } = await supabase.from("areas").insert({
        organization_id: ctx.organization.id,
        kind: input.kind,
        name: input.name,
        code: input.code ?? null,
        description: input.description ?? null,
        business_unit_id: input.businessUnitId ?? null,
        // Un área no tiene padre; la base de datos lo valida también.
        parent_id: input.kind === "department" ? (input.parentId ?? null) : null,
      });
      if (error) throw error;
      revalidatePath(path(slug));
    },
    "Registro creado.",
  );
}

export async function updateArea(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "structure.updateArea",
    updateAreaSchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "org_structure.edit");
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("areas")
        .update({
          kind: input.kind,
          name: input.name,
          code: input.code ?? null,
          description: input.description ?? null,
          business_unit_id: input.businessUnitId ?? null,
          parent_id: input.kind === "department" ? (input.parentId ?? null) : null,
        })
        .eq("id", input.id)
        .eq("organization_id", ctx.organization.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError("El registro no existe.");
      revalidatePath(path(slug));
    },
    "Registro actualizado.",
  );
}

export async function setStructureActive(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "structure.setActive",
    structureActiveSchema,
    formDataToObject(formData),
    async ({ entity, id, active }) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "org_structure.edit");
      const supabase = await createClient();
      const table = entity === "business_unit" ? "business_units" : "areas";
      const { data, error } = await supabase
        .from(table)
        .update({ is_active: active })
        .eq("id", id)
        .eq("organization_id", ctx.organization.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError("El registro no existe.");
      revalidatePath(path(slug));
    },
    "Estado actualizado.",
  );
}

export async function deleteStructureItem(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "structure.delete",
    structureTargetSchema,
    formDataToObject(formData),
    async ({ entity, id }) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "org_structure.delete");
      const supabase = await createClient();
      const table = entity === "business_unit" ? "business_units" : "areas";
      const { data, error } = await supabase
        .from(table)
        .delete()
        .eq("id", id)
        .eq("organization_id", ctx.organization.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new NotFoundError("El registro no existe.");
      revalidatePath(path(slug));
    },
    "Registro eliminado.",
  );
}
