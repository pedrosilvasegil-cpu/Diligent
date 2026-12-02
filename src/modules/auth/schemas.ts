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
export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(10, "Mínimo 10 caracteres")
      .regex(/[A-Z]/, "Incluya al menos una mayúscula")
      .regex(/[a-z]/, "Incluya al menos una minúscula")
      .regex(/[0-9]/, "Incluya al menos un número"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Las contraseñas no coinciden",
    path: ["confirm"],
  });

/**
 * Solo permite redirecciones internas tras iniciar sesión (evita open redirect).
 */
export function safeRedirectPath(next: string | null | undefined, fallback = "/inicio"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\"))
    return fallback;
  return next;
}
