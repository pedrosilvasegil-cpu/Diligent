import type { z } from "zod";
import { toUserMessage } from "@/lib/errors";
import { logger } from "@/lib/logger";

/**
 * Contrato único de respuesta de las Server Actions. La interfaz nunca recibe
 * excepciones: recibe un resultado tipado con mensaje y errores por campo.
 */
export type ActionResult<T = void> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/** Estado inicial para useActionState. */
export const idleState = null;
export type FormState<T = void> = ActionResult<T> | null;

export function formDataToObject(formData: FormData): Record<string, FormDataEntryValue> {
  const out: Record<string, FormDataEntryValue> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("$ACTION")) out[key] = value;
  }
  return out;
}

/**
 * Valida la entrada con Zod, ejecuta el caso de uso y normaliza los errores.
 * Los errores inesperados se registran en el log con contexto.
 */
export async function runAction<S extends z.ZodType, T>(
  name: string,
  schema: S,
  input: unknown,
  handler: (data: z.infer<S>) => Promise<T>,
  successMessage?: string,
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_form";
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { ok: false, error: "Revise los campos marcados.", fieldErrors };
  }
  try {
    const data = await handler(parsed.data);
    return { ok: true, data, message: successMessage };
  } catch (error) {
    // Las redirecciones y notFound() de Next.js se propagan.
    if (error && typeof error === "object" && "digest" in error) {
      const digest = String((error as { digest: unknown }).digest);
      if (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_HTTP_ERROR")) throw error;
    }
    logger.error(`action.${name}.failed`, { error });
    return { ok: false, error: toUserMessage(error) };
  }
}
