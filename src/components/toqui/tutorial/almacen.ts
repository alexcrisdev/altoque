// US-154: lo que Toqui recuerda en el navegador (bienvenida vista, avance de «Primeros pasos»).
// Todo va en try/catch: si el navegador no deja guardar (modo privado, bloqueado), se usa una
// copia en memoria y todo sigue funcionando; solo se olvida al recargar.
import { useSyncExternalStore } from "react";

const EVENTO = "altoque-guia-toqui";
const memoria = new Map<string, string>();

/** Lee un valor. "" si no hay nada guardado. */
export function leerValor(clave: string): string {
  try {
    return globalThis.localStorage?.getItem(clave) ?? memoria.get(clave) ?? "";
  } catch {
    return memoria.get(clave) ?? "";
  }
}

/** Guarda un valor (en memoria siempre y en el navegador si se puede). Nunca lanza errores. */
export function guardarValor(clave: string, valor: string): void {
  memoria.set(clave, valor);
  try {
    globalThis.localStorage?.setItem(clave, valor);
  } catch {
    /* solo queda en memoria */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO));
}

function suscribir(avisar: () => void) {
  window.addEventListener(EVENTO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(EVENTO, avisar);
    window.removeEventListener("storage", avisar);
  };
}

/** Valor guardado, que se actualiza solo. null mientras la página carga (aún no se sabe qué hay). */
export function useValorGuardado(clave: string): string | null {
  return useSyncExternalStore(suscribir, () => leerValor(clave), () => null);
}

export const clavesGuia = (prefijo: string) => ({
  bienvenida: `${prefijo}:bienvenida`,
  primerosPasos: `${prefijo}:primeros-pasos`,
});
