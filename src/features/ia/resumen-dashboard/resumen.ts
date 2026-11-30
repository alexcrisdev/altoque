import "server-only";
import { unstable_cache } from "next/cache";
import type { DatosDashboard } from "../../dashboard/dashboard";
import type { Periodo } from "../../dashboard/periodo-logica";
import { preguntarAClaude } from "../claude";
import { MENSAJE_NO_DISPONIBLE } from "../reglas";
import { INSTRUCCIONES_RESUMEN } from "./instrucciones";
import {
  claveResumen, datosParaResumen, FUNCION_RESUMEN, hayDatos, MAX_TOKENS_RESUMEN, mensajeResumen,
  RESUMEN_SIMULADO, TEXTO_SIN_VENTAS,
} from "./logica";

// US-155: resumen de IA del Dashboard. La base calcula los números (obtenerDashboard) y Claude
// solo los explica. Se guarda en el servidor por restaurante y período con unstable_cache:
// - la clave es SOLO restaurante + período (los números van en el cierre de la función y no
//   cambian la clave): en Hoy, aunque la pantalla se refresque cada 20 s, Claude se llama como
//   mucho una vez cada 30 minutos;
// - un período cerrado (7 días, 30 días, fechas pasadas) se guarda sin vencimiento;
// - se guarda en la caché de datos de Next (en Vercel, compartida entre instancias y deploys);
// - sin migración. «Actualizar resumen» borra solo esa entrada (updateTag con su etiqueta).
// Si Claude falla o se llegó al límite de uso, no se guarda nada y el Dashboard se ve igual.

export type ResumenIA =
  | { ok: true; texto: string; simulada: boolean; generado: string }
  | { ok: false; motivo: string };

class ResumenNoDisponible extends Error {}

// Si Claude falla, no reintentar en cada refresco de la pantalla: esperar un minuto.
const ESPERA_TRAS_FALLA_MS = 60_000;
const fallas = new Map<string, { hasta: number; motivo: string }>();

export async function obtenerResumenIA(
  restauranteId: string, usuarioId: string, periodo: Periodo, datos: DatosDashboard, ahora = Date.now(),
): Promise<ResumenIA> {
  if (!hayDatos(datos)) return { ok: true, texto: TEXTO_SIN_VENTAS, simulada: false, generado: new Date(ahora).toISOString() };
  const { partes, etiqueta, vigencia } = claveResumen(restauranteId, periodo);
  const falla = fallas.get(etiqueta);
  if (falla && falla.hasta > ahora) return { ok: false, motivo: falla.motivo };

  const generar = unstable_cache(
    async () => {
      const respuesta = await preguntarAClaude({
        instrucciones: INSTRUCCIONES_RESUMEN,
        mensajes: [{ rol: "usuario", texto: mensajeResumen(datosParaResumen(periodo, datos)) }],
        maxTokens: MAX_TOKENS_RESUMEN,
        esfuerzo: "low",
        pensar: false, // solo explica números dados: sin razonamiento interno, todo el tope es para el texto
        uso: { restauranteId, usuarioId, funcion: FUNCION_RESUMEN },
        respuestaSimulada: RESUMEN_SIMULADO,
      });
      // Lanzar evita que unstable_cache guarde la falla.
      if (!respuesta.ok) throw new ResumenNoDisponible(respuesta.motivo);
      return { texto: respuesta.texto, simulada: respuesta.simulada, generado: new Date().toISOString() };
    },
    partes,
    { revalidate: vigencia, tags: [etiqueta] },
  );

  try {
    return { ok: true, ...(await generar()) };
  } catch (error) {
    const motivo = error instanceof ResumenNoDisponible ? error.message : MENSAJE_NO_DISPONIBLE;
    fallas.set(etiqueta, { hasta: ahora + ESPERA_TRAS_FALLA_MS, motivo });
    return { ok: false, motivo };
  }
}

/** Borra el resumen guardado de ese restaurante y período (lo usa «Actualizar resumen»). */
export function etiquetaResumen(restauranteId: string, periodo: Periodo): string {
  return claveResumen(restauranteId, periodo).etiqueta;
}

export function olvidarFalla(etiqueta: string) {
  fallas.delete(etiqueta);
}
