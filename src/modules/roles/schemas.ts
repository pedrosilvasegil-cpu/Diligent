import { z } from "zod";
import { isPermission } from "@/lib/auth/permissions";

const permissionsSchema = z
  .array(z.string())
  .max(200)
  .transform((list) => [...new Set(list)])
  .superRefine((list, ctx) => {
    const bad = list.find((p) => !isPermission(p));
    if (bad) {
      // Incluye los permisos de plataforma (platform.admin): nunca asignables a un rol de empresa.
      ctx.addIssue({ code: "custom", message: `Permiso no permitido: ${bad}` });
    }
    if (list.length === 0)
      ctx.addIssue({ code: "custom", message: "Seleccione al menos un permiso" });
  });

export const roleInputSchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(80, "Máximo 80 caracteres"),
  description: z
    .string()
    .trim()
    .max(300, "Máximo 300 caracteres")
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  permissions: permissionsSchema,
});

export const updateRoleSchema = roleInputSchema.extend({ roleId: z.uuid() });
export const deleteRoleSchema = z.object({ roleId: z.uuid() });
export const duplicateRoleSchema = z.object({ roleId: z.uuid() });

/** Clave técnica única para roles personalizados (no se muestra al usuario). */
export function customRoleKey(random: string = crypto.randomUUID()): string {
  return `custom_${random
    .replace(/[^a-f0-9]/gi, "")
    .slice(0, 12)
    .toLowerCase()}`;
}
