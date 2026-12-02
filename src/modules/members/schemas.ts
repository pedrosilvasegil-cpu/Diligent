import { z } from "zod";
import { emailSchema } from "@/modules/auth/schemas";

export const inviteMemberSchema = z.object({
  email: emailSchema,
  fullName: z
    .string()
    .trim()
    .max(200)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  roleId: z.uuid({ message: "Seleccione un rol" }),
  businessUnitIds: z.array(z.uuid()).max(50).default([]),
});

export const memberBusinessUnitsSchema = z.object({
  membershipId: z.uuid(),
  businessUnitIds: z.array(z.uuid()).max(50),
});

export const changeMemberRoleSchema = z.object({
  membershipId: z.uuid(),
  roleId: z.uuid({ message: "Seleccione un rol" }),
});

export const memberStatusSchema = z.object({
  membershipId: z.uuid(),
  status: z.enum(["active", "disabled"]),
});

export const resendInvitationSchema = z.object({ membershipId: z.uuid() });
