import "server-only";

import { requerirPanel } from "../auth/sesion";
import { obtenerResumenIA, type ResumenIA } from "../ia/resumen-dashboard/resumen";
import { obtenerDashboard, type DatosDashboard } from "./dashboard";
import { obtenerDashboardGuardado, satisfaccionCerrada } from "./dashboard-guardado";
import { claveDashboard, leerPeriodo, type Periodo } from "./periodo-logica";

// US-155: lo que lee la página del Dashboard. Solo servidor y NO es una acción de servidor
// (no se puede llamar desde el navegador): así nadie puede mandarle a Claude datos inventados.
// Siempre OWNER/ADMIN y el restaurante de la sesión.

export type ConsultaDashboard =
  | { ok: true; periodo: Periodo; datos: DatosDashboard; restauranteId: string; usuarioId: string; esDueno: boolean }
  | { ok: false; error: string; desde: string; hasta: string; hoy: string };

export async function consultarDashboard(parametros: Record<string, string | string[] | undefined>): Promise<ConsultaDashboard> {
  const { restauranteId, usuario, roles } = await requerirPanel("admin");
  const lectura = leerPeriodo(parametros);
  if (!lectura.ok) return lectura;
  try {
    // US-155: períodos cerrados desde la caché; Hoy (y fechas con hoy) en vivo. Si la caché falla, en vivo.
    const clave = claveDashboard(restauranteId, lectura.periodo);
    const datos = clave
      ? await Promise.all([
          obtenerDashboardGuardado(clave.restauranteId, clave.tipo, clave.desde, clave.hasta),
          satisfaccionCerrada(restauranteId, clave), // en vivo: la caché no puede leer calificaciones
        ]).then(([guardado, satisfaccion]) => ({ ...guardado, satisfaccion }))
        .catch(() => obtenerDashboard(restauranteId, lectura.periodo))
      : await obtenerDashboard(restauranteId, lectura.periodo);
    return { ok: true, periodo: lectura.periodo, datos, restauranteId, usuarioId: usuario.id, esDueno: roles.includes("OWNER") };
  } catch {
    return { ok: false, error: "No se pudo cargar el Dashboard. Inténtalo de nuevo.", desde: lectura.periodo.desde, hasta: lectura.periodo.hasta, hoy: lectura.periodo.hoy };
  }
}

/** El resumen de IA de lo que ya se consultó (mismos números que ve el dueño). */
export async function consultarResumen(consulta: ConsultaDashboard): Promise<ResumenIA | null> {
  if (!consulta.ok) return null;
  return obtenerResumenIA(consulta.restauranteId, consulta.usuarioId, consulta.periodo, consulta.datos);
}
