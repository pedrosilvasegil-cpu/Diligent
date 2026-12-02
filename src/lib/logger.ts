/**
 * Logger estructurado mínimo (JSON por línea), compatible con los logs de Vercel.
 * Sustituible por un proveedor (Sentry, Axiom, Datadog) sin cambiar los llamadores.
 */
type Level = "debug" | "info" | "warn" | "error";

function serializeError(error: unknown) {
  if (error instanceof Error)
    return { name: error.name, message: error.message, stack: error.stack };
  return error;
}

function write(level: Level, message: string, context?: Record<string, unknown>) {
  if (level === "debug" && process.env.NODE_ENV === "production") return;
  const entry = {
    level,
    message,
    time: new Date().toISOString(),
    ...(context
      ? Object.fromEntries(
          Object.entries(context).map(([k, v]) => [k, k === "error" ? serializeError(v) : v]),
        )
      : {}),
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) => write("debug", message, context),
  info: (message: string, context?: Record<string, unknown>) => write("info", message, context),
  warn: (message: string, context?: Record<string, unknown>) => write("warn", message, context),
  error: (message: string, context?: Record<string, unknown>) => write("error", message, context),
};
