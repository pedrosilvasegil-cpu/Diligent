import { z } from "zod";
import { countrySchema } from "@/modules/organizations/schemas";

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const createThirdPartySchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(200, "Máximo 200 caracteres"),
  taxId: optional(40),
  country: countrySchema,
  category: optional(80),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.email({ message: "Correo electrónico no válido" }).nullable())
    .optional(),
});

export type CreateThirdPartyInput = z.infer<typeof createThirdPartySchema>;
