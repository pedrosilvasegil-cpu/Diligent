/**
 * Errores de dominio y traducción a mensajes seguros para el usuario.
 * Nunca se muestran detalles internos (SQL, trazas) en la interfaz.
 */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "UNAUTHENTICATED"
      | "FORBIDDEN"
      | "NOT_FOUND"
      | "VALIDATION"
      | "CONFLICT"
      | "CONFIGURATION"
      | "INTERNAL" = "INTERNAL",
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "No tiene permisos para realizar esta acción.") {
    super(message, "FORBIDDEN");
  }
}

export class NotFoundError extends AppError {
  constructor(message = "El recurso solicitado no existe.") {
    super(message, "NOT_FOUND");
  }
}

/** Forma mínima de un error de PostgREST / Postgres devuelto por supabase-js. */
export interface PostgrestLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

const POSTGRES_MESSAGES: Record<string, string> = {
  "23505": "Ya existe un registro con esos datos.",
  "23503": "El registro está relacionado con otros datos y no puede modificarse.",
  "23514": "Los datos no cumplen las reglas de validación.",
  "22023": "Valor no válido.",
  "42501": "No tiene permisos para realizar esta acción.",
  PGRST116: "El recurso solicitado no existe.",
};

/** Códigos de las excepciones propias (RAISE EXCEPTION) cuyo mensaje ya está en español. */
const OWN_MESSAGE_CODES = new Set(["P0001"]);

/** Convierte cualquier error en un mensaje en español apto para la interfaz. */
export function toUserMessage(error: unknown): string {
  if (error instanceof AppError) return error.message;
  if (error && typeof error === "object" && "code" in error) {
    const code = String((error as PostgrestLikeError).code ?? "");
    const own = (error as PostgrestLikeError).message;
    if (OWN_MESSAGE_CODES.has(code) && own) return own;
    const known = POSTGRES_MESSAGES[code];
    if (known) {
      // Las guardas de la base de datos (código 42501) ya envían mensajes en español.
      const message = (error as PostgrestLikeError).message;
      return code === "42501" && message && !/row-level security/i.test(message) ? message : known;
    }
  }
  return "Ocurrió un error inesperado. Intente nuevamente.";
}
