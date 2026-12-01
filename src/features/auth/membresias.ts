// Revisión Sprint 12 (US-169): una cuenta puede tener membresías en varios restaurantes y la base
// (PostgREST) no garantiza en qué orden las devuelve. Para que cada panel y cada acción trabajen
// SIEMPRE sobre el mismo restaurante, se elige de forma determinista: la membresía más antigua;
// si no trae fecha (o empatan), la de menor restaurantId. Sin selector de restaurante (por ahora).
// Lógica pura (sin servidor ni alias) para poder probarla con Vitest.

export type MembresiaOrdenable = { restaurantId: string; rol: string; desde?: string | null };

function comparar(a: MembresiaOrdenable, b: MembresiaOrdenable): number {
  // Sin fecha va al final: orden total aunque solo algunas la traigan.
  const fechaA = a.desde ?? "￿";
  const fechaB = b.desde ?? "￿";
  if (fechaA !== fechaB) return fechaA < fechaB ? -1 : 1;
  if (a.restaurantId !== b.restaurantId) return a.restaurantId < b.restaurantId ? -1 : 1;
  return a.rol < b.rol ? -1 : a.rol > b.rol ? 1 : 0;
}

export function ordenarMembresias<T extends MembresiaOrdenable>(membresias: readonly T[]): T[] {
  return [...membresias].sort(comparar);
}

// La membresía con la que se trabaja en un panel o acción: la más antigua entre las que tienen
// alguno de esos roles. `undefined` si no hay sesión o ninguna coincide.
export function membresiaDelPanel<T extends MembresiaOrdenable>(
  sesion: { membresias: readonly T[] } | null | undefined,
  roles: readonly string[],
): T | undefined {
  if (!sesion) return undefined;
  return ordenarMembresias(sesion.membresias.filter((m) => roles.includes(m.rol)))[0];
}
