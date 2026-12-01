import "server-only";
import { obtenerSesion } from "../auth/sesion";
import { membresiaDelPanel } from "../auth/membresias";

// US-167: el cuadre lo ven CASHIER, ADMIN y OWNER. Rol y restaurante salen de la SESIÓN.
export const ROLES_CUADRE = ["CASHIER", "ADMIN", "OWNER"] as const;

export async function accesoCuadre(): Promise<{ restauranteId: string; usuarioId: string } | null> {
  const sesion = await obtenerSesion();
  const membresia = membresiaDelPanel(sesion, ROLES_CUADRE);
  return sesion && membresia ? { restauranteId: membresia.restaurantId, usuarioId: sesion.usuario.id } : null;
}
