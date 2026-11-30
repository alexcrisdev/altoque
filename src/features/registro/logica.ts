// US-169 (Fase 2): validación de «Crear mi restaurante». La base vuelve a validar lo mismo
// (crear_restaurante_propio). Sin "@/" (la importan las pruebas unitarias).

export type DatosRestaurante = { nombre: string; local: string; persona: string };
export type ErroresRestaurante = Partial<Record<keyof DatosRestaurante, string>>;

export const LIMITES = { nombre: [2, 80], local: [2, 60], persona: [2, 80] } as const;

const limpiar = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

export function validarRestaurante(datos: { nombre?: unknown; local?: unknown; persona?: unknown }):
  | { ok: true; valor: DatosRestaurante }
  | { ok: false; errores: ErroresRestaurante } {
  const valor = { nombre: limpiar(datos.nombre), local: limpiar(datos.local), persona: limpiar(datos.persona) };
  const errores: ErroresRestaurante = {};
  const fuera = (texto: string, [min, max]: readonly [number, number]) => texto.length < min || texto.length > max;
  if (fuera(valor.nombre, LIMITES.nombre)) errores.nombre = "Escribe el nombre del restaurante (2 a 80 caracteres).";
  if (fuera(valor.local, LIMITES.local)) errores.local = "Escribe el nombre del local (2 a 60 caracteres).";
  if (fuera(valor.persona, LIMITES.persona)) errores.persona = "Escribe tu nombre (2 a 80 caracteres).";
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, valor };
}

const MENSAJES: Readonly<Record<string, string>> = {
  ALREADY_HAS_RESTAURANT: "Tu cuenta ya pertenece a un restaurante.",
  INVALID_RESTAURANT_NAME: "Escribe el nombre del restaurante (2 a 80 caracteres).",
  INVALID_BRANCH_NAME: "Escribe el nombre del local (2 a 60 caracteres).",
  INVALID_NAME: "Escribe tu nombre (2 a 80 caracteres).",
  FORBIDDEN: "Inicia sesión para crear tu restaurante.",
};

export function mensajeErrorRegistro(codigo: string | null | undefined): string {
  const clave = Object.keys(MENSAJES).find((c) => codigo?.includes(c));
  return clave ? MENSAJES[clave] : "No se pudo crear el restaurante. Inténtalo otra vez.";
}
