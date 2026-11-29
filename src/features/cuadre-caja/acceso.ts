import "server-only";
import { obtenerSesion } from "../auth/sesion";

// US-167: el cuadre lo ven CASHIER, ADMIN y OWNER. Rol y restaurante salen de la SESIÓN.
export const ROLES_CUADRE = ["CASHIER", "ADMIN", "OWNER"] as const;

export async function accesoCuadre(): Promise<{ restauranteId: string; usuarioId: string } | null> {
  const sesion = await obtenerSesion();
  const membresia = sesion?.membresias.find((m) => (ROLES_CUADRE as readonly string[]).includes(m.rol));
  return sesion && membresia ? { restauranteId: membresia.restaurantId, usuarioId: sesion.usuario.id } : null;
}
