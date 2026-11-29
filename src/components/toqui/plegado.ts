// US-152: plegado opcional del chat de Toqui (guías arriba, preguntas sugeridas abajo). Lógica pura:
// sin React ni navegador (la usan las pruebas unitarias).

export type SeccionPlegable = "guias" | "sugerencias";
/** true = desplegada, false = plegada, sin valor = no se eligió. */
export type Plegado = Partial<Record<SeccionPlegable, boolean>>;

/** Lee la elección guardada en el navegador. Si falta o está dañada, no hay elección. */
export function leerPlegado(guardado: string | null): Plegado {
  if (!guardado) return {};
  try {
    const valor: unknown = JSON.parse(guardado);
    if (!valor || typeof valor !== "object") return {};
    const v = valor as Record<string, unknown>;
    return {
      ...(typeof v.guias === "boolean" ? { guias: v.guias } : {}),
      ...(typeof v.sugerencias === "boolean" ? { sugerencias: v.sugerencias } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * ¿Está desplegada? Primero lo que pasó en esta visita (tocar una pregunta sugerida la pliega),
 * luego la elección guardada y, si no hay, automático: desplegada hasta que la persona pregunta algo.
 */
export function seccionAbierta(
  seccion: SeccionPlegable,
  estado: { enVisita: Plegado; eleccion: Plegado; hayPreguntas: boolean },
): boolean {
  return estado.enVisita[seccion] ?? estado.eleccion[seccion] ?? !estado.hayPreguntas;
}
