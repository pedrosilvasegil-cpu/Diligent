export const TAX_ID_TYPES = {
  RUC: "RUC",
  NIT: "NIT",
  RFC: "RFC",
  CUIT: "CUIT",
  RUT: "RUT",
  CIF: "CIF / NIF",
  EIN: "EIN",
  OTHER: "Otro documento tributario",
} as const;

export type TaxIdType = keyof typeof TAX_ID_TYPES;

/**
 * Valida el formato del documento tributario. Para el RUC peruano exige 11 dígitos
 * con un prefijo de contribuyente válido; para el resto, un formato genérico.
 * Devuelve un mensaje de error o null.
 */
export function validateTaxId(
  value: string | null | undefined,
  type: string | null | undefined,
  country: string | null | undefined,
): string | null {
  if (!value) return null;
  const compact = value.replace(/[\s.-]/g, "");
  if (type === "RUC" && country === "PE") {
    return /^(10|15|16|17|20)\d{9}$/.test(compact)
      ? null
      : "El RUC peruano tiene 11 dígitos y empieza por 10, 15, 16, 17 o 20.";
  }
  if (type === "RUC" && country === "EC") {
    return /^\d{13}$/.test(compact) ? null : "El RUC ecuatoriano tiene 13 dígitos.";
  }
  return /^[A-Za-z0-9./-]{5,40}$/.test(value.trim())
    ? null
    : "Use entre 5 y 40 letras, números, puntos, guiones o barras.";
}
