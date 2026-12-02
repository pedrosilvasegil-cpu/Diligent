/**
 * Serialización CSV segura. Las celdas que empiezan por = + - @ (o tabulación/retorno)
 * se prefijan con una comilla para evitar la inyección de fórmulas al abrir en Excel.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(","));
  // BOM para que Excel reconozca UTF-8 (tildes y ñ).
  return `﻿${lines.join("\r\n")}\r\n`;
}
