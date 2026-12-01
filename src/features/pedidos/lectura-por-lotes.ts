// Revisión Sprint 12 (US-157): PostgREST corta cada respuesta en 1000 filas. Para no perder pagos ni
// boletas, la lista de Pedidos los pide SOLO de los pedidos y cuentas que muestra, en lotes de ids
// (URLs cortas) y paginando cada lote con .range() hasta que no quede nada.
// Lógica pura (sin Supabase ni alias) para poder probarla con Vitest.

export const TAM_LOTE_IDS = 200;
export const TAM_PAGINA = 1000;

type Respuesta<T> = { data: T[] | null; error: { code?: string; message?: string } | null };
/** Una página de la consulta: filas `desde`..`hasta` (inclusive, como .range de Supabase). */
export type PaginaPorIds<T> = (lote: string[], desde: number, hasta: number) => PromiseLike<Respuesta<T>>;

export function enLotes<T>(valores: readonly T[], tamano = TAM_LOTE_IDS): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < valores.length; i += tamano) lotes.push(valores.slice(i, i + tamano));
  return lotes;
}

/** Lee todas las filas de un lote, página por página, hasta recibir una página incompleta. */
export async function leerLoteCompleto<T>(lote: string[], pagina: PaginaPorIds<T>, tamano = TAM_PAGINA): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += tamano) {
    const { data, error } = await pagina(lote, desde, desde + tamano - 1);
    // Solo el código de la base (nunca su mensaje): se puede registrar sin datos sensibles.
    if (error) throw Object.assign(new Error("No se pudo leer por lotes."), { codigo: error.code ?? "ERROR" });
    filas.push(...(data ?? []));
    if ((data ?? []).length < tamano) return filas;
  }
}

/** Todas las filas de esos ids (sin repetir ids; nada que pedir si la lista está vacía). */
export async function leerPorIds<T>(ids: readonly (string | null | undefined)[], pagina: PaginaPorIds<T>, tamano = TAM_PAGINA): Promise<T[]> {
  const unicos = [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0))];
  const lotes = await Promise.all(enLotes(unicos).map((lote) => leerLoteCompleto(lote, pagina, tamano)));
  return lotes.flat();
}

/** Une filas que llegaron por pedido y por cuenta: una fila con los dos ids no se cuenta dos veces. */
export function sinRepetidos<T extends { id: string }>(filas: readonly T[]): T[] {
  const vistas = new Map<string, T>();
  for (const fila of filas) if (!vistas.has(fila.id)) vistas.set(fila.id, fila);
  return [...vistas.values()];
}
