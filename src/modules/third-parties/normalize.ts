/**
 * Normalizadores equivalentes a public.normalize_tax_id / public.normalize_name (migración 0010).
 * Sirven para detectar duplicados dentro de un mismo archivo de importación; la comparación
 * contra la base de datos la hace PostgreSQL con las funciones originales.
 */
export function normalizeTaxId(value: string | null | undefined): string | null {
  const v = (value ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return v === "" ? null : v;
}

const SUFFIXES = /(^| )(sac|sa|srl|sas|ltda|eirl|cia|inc|llc|ltd|cv|spa|sl|gmbh|corp|co)( |$)/g;

export function normalizeName(value: string | null | undefined): string | null {
  const lowered = (value ?? "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[áàäâ]/g, "a")
    .replace(/[éèëê]/g, "e")
    .replace(/[íìïî]/g, "i")
    .replace(/[óòöô]/g, "o")
    .replace(/[úùüû]/g, "u")
    .replace(/ñ/g, "n")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, " ");
  // Dos pasadas: los sufijos consecutivos comparten el espacio separador.
  const stripped = lowered.replace(SUFFIXES, " ").replace(SUFFIXES, " ").trim();
  return stripped === "" ? null : stripped;
}
