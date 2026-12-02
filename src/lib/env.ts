import { z } from "zod";

/**
 * Validación centralizada de variables de entorno.
 *
 * Las variables públicas (NEXT_PUBLIC_*) se leen de forma explícita para que
 * Next.js pueda incrustarlas en el bundle del navegador.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ message: "NEXT_PUBLIC_SUPABASE_URL debe ser una URL válida" }),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20, "NEXT_PUBLIC_SUPABASE_ANON_KEY no es válida"),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
});

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, "SUPABASE_SERVICE_ROLE_KEY no es válida"),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

function rawPublicEnv() {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || undefined,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || undefined,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || undefined,
  };
}

export function parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv {
  const result = publicEnvSchema.safeParse(raw);
  if (!result.success) {
    const detail = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new ConfigurationError(`Configuración incompleta. ${detail.join("; ")}`);
  }
  return result.data;
}

/** Variables públicas validadas. Lanza ConfigurationError si faltan. */
export function getPublicEnv(): PublicEnv {
  return parsePublicEnv(rawPublicEnv());
}

/** Indica si Supabase está configurado (sin lanzar errores). */
export function isSupabaseConfigured(): boolean {
  return publicEnvSchema.safeParse(rawPublicEnv()).success;
}

/** Variables exclusivas de servidor. Nunca importar desde componentes cliente. */
export function getServerEnv(): ServerEnv {
  const result = serverEnvSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || undefined,
  });
  if (!result.success) {
    throw new ConfigurationError(
      "Falta SUPABASE_SERVICE_ROLE_KEY: necesaria para invitar usuarios. Ver README.md.",
    );
  }
  return result.data;
}
