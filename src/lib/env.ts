import { z } from "zod";
import type { SessionPolicy } from "@/lib/auth/session-policy";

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

/**
 * Política de sesión de la aplicación (además de la de Supabase Auth):
 * - inactividad: se cierra la sesión tras N minutos sin actividad;
 * - duración máxima: se cierra la sesión pasadas N horas desde el inicio.
 */
export type { SessionPolicy };

function boundedNumber(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number(value);
  if (!value || !Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function getSessionPolicy(
  raw: Record<string, string | undefined> = {
    SESSION_IDLE_MINUTES: process.env.SESSION_IDLE_MINUTES,
    SESSION_MAX_HOURS: process.env.SESSION_MAX_HOURS,
  },
): SessionPolicy {
  return {
    idleMs: boundedNumber(raw.SESSION_IDLE_MINUTES, 30, 5, 1440) * 60_000,
    maxMs: boundedNumber(raw.SESSION_MAX_HOURS, 12, 1, 168) * 3_600_000,
  };
}

/** Secreto para firmar la cookie de sesión. Por defecto reutiliza la service role key. */
export function getSessionSecret(
  raw: Record<string, string | undefined> = {
    SESSION_SECRET: process.env.SESSION_SECRET,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  },
): string | null {
  const secret = raw.SESSION_SECRET || raw.SUPABASE_SERVICE_ROLE_KEY;
  return secret && secret.length >= 20 ? secret : null;
}

/** Supabase (variables públicas) y secreto de sesión disponibles. */
export function isPlatformConfigured(): boolean {
  return isSupabaseConfigured() && getSessionSecret() !== null;
}
