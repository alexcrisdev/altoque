import "server-only";

import { requerirPanel } from "../auth/sesion";
import { obtenerResumenIA, type ResumenIA } from "../ia/resumen-dashboard/resumen";
import { obtenerDashboard, type DatosDashboard } from "./dashboard";
import { obtenerDashboardGuardado } from "./dashboard-guardado";
import { claveDashboard, leerPeriodo, type Periodo } from "./periodo-logica";
import { leerTarjetas } from "./preferencias";
import { consultasNecesarias, tarjetasVisibles, type IdTarjeta } from "./tarjetas";

// US-155: lo que lee la página del Dashboard. Solo servidor y NO es una acción de servidor
// (no se puede llamar desde el navegador): así nadie puede mandarle a Claude datos inventados.
// Siempre OWNER/ADMIN y el restaurante de la sesión.

export type ConsultaDashboard =
  | {
      ok: true; periodo: Periodo; datos: DatosDashboard; restauranteId: string; usuarioId: string; esDueno: boolean;
      /** Personalizable: las elegidas (en orden) y las que se ven en este período (sin «solo Hoy» fuera de Hoy). */
      tarjetas: IdTarjeta[]; visibles: IdTarjeta[];
    }
  | { ok: false; error: string; desde: string; hasta: string; hoy: string; tarjetas: IdTarjeta[] };

export async function consultarDashboard(parametros: Record<string, string | string[] | undefined>): Promise<ConsultaDashboard> {
  const { restauranteId, usuario, roles } = await requerirPanel("admin");
  const tarjetas = await leerTarjetas(restauranteId, usuario.id);
  const lectura = leerPeriodo(parametros);
  if (!lectura.ok) return { ...lectura, tarjetas };
  // Personalizable: solo se consulta lo que piden las tarjetas visibles.
  const visibles = tarjetasVisibles(tarjetas, lectura.periodo.tipo);
  const grupos = consultasNecesarias(visibles);
  try {
    // US-155: períodos cerrados desde la caché (por grupo); Hoy (y fechas con hoy) en vivo. Si la caché falla, en vivo.
    const clave = claveDashboard(restauranteId, lectura.periodo);
    const enVivo = () => obtenerDashboard(restauranteId, lectura.periodo, Date.now(), undefined, grupos);
    const datos = clave ? await obtenerDashboardGuardado(restauranteId, clave, grupos).catch(enVivo) : await enVivo();
    return { ok: true, periodo: lectura.periodo, datos, restauranteId, usuarioId: usuario.id, esDueno: roles.includes("OWNER"), tarjetas, visibles };
  } catch {
    return { ok: false, error: "No se pudo cargar el Dashboard. Inténtalo de nuevo.", desde: lectura.periodo.desde, hasta: lectura.periodo.hasta, hoy: lectura.periodo.hoy, tarjetas };
  }
}

/** El resumen de IA de lo que ya se consultó (mismos números que ve el dueño). Oculto = no se llama a Claude. */
export async function consultarResumen(consulta: ConsultaDashboard): Promise<ResumenIA | null> {
  if (!consulta.ok || !consulta.visibles.includes("resumen-ia")) return null;
  return obtenerResumenIA(consulta.restauranteId, consulta.usuarioId, consulta.periodo, consulta.datos);
}
