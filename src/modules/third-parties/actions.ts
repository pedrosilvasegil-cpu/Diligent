"use server";

import { revalidatePath } from "next/cache";
import { formDataToObject, runAction, type FormState } from "@/lib/action-result";
import { assertPermission, getOrgContext } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { createThirdPartySchema } from "./schemas";

export async function createThirdParty(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return runAction(
    "thirdParties.create",
    createThirdPartySchema,
    formDataToObject(formData),
    async (input) => {
      const ctx = await getOrgContext(slug);
      assertPermission(ctx, "third_parties.manage");
      if (!ctx.enabledModules.includes("third_party_dd")) {
        throw new ForbiddenError(
          "El módulo de debida diligencia no está activo para esta empresa.",
        );
      }
      const supabase = await createClient();
      const { error } = await supabase.from("third_parties").insert({
        organization_id: ctx.organization.id,
        name: input.name,
        tax_id: input.taxId ?? null,
        country: input.country ?? null,
        category: input.category ?? null,
        contact_email: input.contactEmail ?? null,
      });
      if (error) throw error;
      revalidatePath(`/empresa/${slug}/terceros`);
      revalidatePath(`/empresa/${slug}`);
    },
    "Tercero registrado.",
  );
}
