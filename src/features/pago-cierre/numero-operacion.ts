// US-166: n.º de operación de una captura del cliente (lógica pura). Misma regla que la base
// (private.us166_numero_operacion): sin espacios ni guiones, solo dígitos, de 6 a 12.

export const MENSAJE_NUMERO_INVALIDO = "El n.º de operación debe tener de 6 a 12 dígitos (sin letras).";
export const MENSAJE_OPERACION_DUPLICADA =
  "Ese n.º de operación ya se usó en otro pago de este restaurante. Revisa la captura";

/** "1234 5678", "1234-5678" → "12345678". Vacío → null (no se manda). Inválido → "INVALIDO". */
export function normalizarNumeroOperacion(valor: unknown): string | null | "INVALIDO" {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== "string") return "INVALIDO";
  const limpio = valor.replace(/[\s-]/g, "");
  if (limpio === "") return null;
  return /^\d{6,12}$/.test(limpio) ? limpio : "INVALIDO";
}
