import { z } from "zod";

export const emailSchema = z
  .string({ message: "Ingrese su correo electrónico" })
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: "Correo electrónico no válido" }));

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Ingrese su contraseña"),
  next: z.string().optional(),
});

export const passwordResetSchema = z.object({ email: emailSchema });

/** Política mínima de contraseñas; reforzar también en Supabase Auth (SECURITY.md). */
export const passwordRule = z
  .string()
  .min(10, "Mínimo 10 caracteres")
  .max(72, "Máximo 72 caracteres")
  .regex(/[A-Z]/, "Incluya al menos una mayúscula")
  .regex(/[a-z]/, "Incluya al menos una minúscula")
  .regex(/[0-9]/, "Incluya al menos un número");

export const newPasswordSchema = z
  .object({ password: passwordRule, confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    message: "Las contraseñas no coinciden",
    path: ["confirm"],
  });

export const changePasswordSchema = z
  .object({
    current: z.string().min(1, "Ingrese su contraseña actual"),
    password: passwordRule,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Las contraseñas no coinciden",
    path: ["confirm"],
  })
  .refine((v) => v.password !== v.current, {
    message: "La nueva contraseña debe ser distinta de la actual",
    path: ["password"],
  });

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Mínimo 2 caracteres").max(200, "Máximo 200 caracteres"),
});

export const emailChangeSchema = z.object({ email: emailSchema });

/** Código TOTP de 6 dígitos (se aceptan espacios intermedios: "123 456"). */
export const mfaCodeSchema = z
  .string({ message: "Ingrese el código" })
  .transform((v) => v.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "Ingrese los 6 dígitos del código"));

export const mfaChallengeSchema = z.object({ code: mfaCodeSchema, next: z.string().optional() });
export const mfaVerifyEnrollmentSchema = z.object({ factorId: z.uuid(), code: mfaCodeSchema });
export const mfaUnenrollSchema = z.object({ factorId: z.uuid() });

export const accountStatusSchema = z.object({
  userId: z.uuid(),
  status: z.enum(["active", "blocked", "inactive"], { message: "Estado no válido" }),
  reason: z
    .string()
    .trim()
    .max(300, "Máximo 300 caracteres")
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
});

export const userIdSchema = z.object({ userId: z.uuid() });

/**
 * Solo permite redirecciones internas tras iniciar sesión (evita open redirect).
 */
export function safeRedirectPath(next: string | null | undefined, fallback = "/inicio"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\"))
    return fallback;
  return next;
}
