"use server";

import { accesoCuadre } from "./acceso";
import { obtenerCuadreDia } from "./cuadre";
import { calcularDiferencia, leerEfectivoContado, type CuadreDia, type Diferencia } from "./cuadre-logica";

// US-167: cuadre del día. Los números los calcula la base en el servidor; el navegador solo
// manda el efectivo contado (texto), que se valida aquí.

export type RespuestaCuadre =
  | { ok: true; cuadre: CuadreDia; diferencia: Diferencia | null }
  | { ok: false; mensaje: string };

const MENSAJE_SIN_PERMISO = "No tienes permiso para ver el cuadre de caja.";
const MENSAJE_ERROR = "No se pudo calcular el cuadre del día. Intenta de nuevo.";

export async function calcularCuadreAction(contado: unknown): Promise<RespuestaCuadre> {
  const acceso = await accesoCuadre();
  if (!acceso) return { ok: false, mensaje: MENSAJE_SIN_PERMISO };
  const efectivo = leerEfectivoContado(contado);
  if (!efectivo.ok) return { ok: false, mensaje: efectivo.mensaje };
  try {
    const cuadre = await obtenerCuadreDia(acceso.restauranteId);
    return { ok: true, cuadre, diferencia: calcularDiferencia(cuadre.efectivoCentimos, efectivo.centimos) };
  } catch {
    return { ok: false, mensaje: MENSAJE_ERROR };
  }
}
