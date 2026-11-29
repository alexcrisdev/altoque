// US-157: filtros de la tabla de Productos (lógica pura, sin Supabase).

const sinTildes = (texto: string) => texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Por categoría (id; "" = todas) y por nombre (sin tildes ni mayúsculas). Mantiene el orden. */
export function filtrarProductos<P extends { name: string; category_id: string }>(
  productos: readonly P[],
  filtro: { categoria: string; busqueda: string },
): P[] {
  const texto = sinTildes(filtro.busqueda);
  return productos.filter((p) => (!filtro.categoria || p.category_id === filtro.categoria) && (!texto || sinTildes(p.name).includes(texto)));
}
