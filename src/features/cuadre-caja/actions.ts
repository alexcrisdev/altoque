"use server";

import { preguntarAClaude } from "../ia/claude";
import { accesoCuadre } from "./acceso";
import { obtenerCuadreDia } from "./cuadre";
import {
  calcularDiferencia, esperadoEnCajon, leerEfectivoContado, leerFondoInicial, type CuadreDia, type Diferencia,
} from "./cuadre-logica";
import {
  FUNCION_USO, INSTRUCCIONES, MAX_TOKENS, MENSAJE_CIFRAS, cifrasInventadas, datosParaToqui, mensajeParaToqui, respuestaSimulada,
} from "./toqui-logica";

// US-167: cuadre del día. Los números los calcula la base en el servidor; el navegador solo
// manda el efectivo contado (texto), que se valida aquí.

export type RespuestaCuadre =
  | { ok: true; cuadre: CuadreDia; fondoCentimos: number; esperadoCajonCentimos: number; diferencia: Diferencia | null }
  | { ok: false; mensaje: string };

const MENSAJE_SIN_PERMISO = "No tienes permiso para ver el cuadre de caja.";
const MENSAJE_ERROR = "No se pudo calcular el cuadre del día. Intenta de nuevo.";

/** Efectivo contado y fondo inicial, validados en el servidor (el fondo vacío vale 0). */
function leerMontos(contado: unknown, fondo: unknown) {
  const efectivo = leerEfectivoContado(contado);
  if (!efectivo.ok) return efectivo;
  const inicial = leerFondoInicial(fondo);
  if (!inicial.ok) return inicial;
  return { ok: true as const, contado: efectivo.centimos, fondo: inicial.centimos };
}

export async function calcularCuadreAction(contado: unknown, fondo: unknown = null): Promise<RespuestaCuadre> {
  const acceso = await accesoCuadre();
  if (!acceso) return { ok: false, mensaje: MENSAJE_SIN_PERMISO };
  const montos = leerMontos(contado, fondo);
  if (!montos.ok) return { ok: false, mensaje: montos.mensaje };
  try {
    const cuadre = await obtenerCuadreDia(acceso.restauranteId);
    const esperado = esperadoEnCajon(cuadre.efectivoCentimos, montos.fondo);
    return {
      ok: true, cuadre, fondoCentimos: montos.fondo, esperadoCajonCentimos: esperado,
      diferencia: calcularDiferencia(esperado, montos.contado),
    };
  } catch {
    return { ok: false, mensaje: MENSAJE_ERROR };
  }
}

export type RespuestaToquiCuadre =
  | { ok: true; texto: string; verificada: boolean; simulada: boolean }
  | { ok: false; mensaje: string };

/**
 * «Explicar con Toqui»: Claude explica los números que YA calculó la base y sugiere qué revisar.
 * A Claude solo van totales y referencias de cuentas (sin nombres, correos ni teléfonos). Si la
 * respuesta trae una cifra que no estaba en los datos, se muestra un mensaje genérico.
 */
export async function explicarCuadreAction(contado: unknown, fondo: unknown = null): Promise<RespuestaToquiCuadre> {
  const acceso = await accesoCuadre();
  if (!acceso) return { ok: false, mensaje: MENSAJE_SIN_PERMISO };
  const montos = leerMontos(contado, fondo);
  if (!montos.ok) return { ok: false, mensaje: montos.mensaje };

  let cuadre: CuadreDia;
  try {
    cuadre = await obtenerCuadreDia(acceso.restauranteId);
  } catch {
    return { ok: false, mensaje: MENSAJE_ERROR };
  }
  const esperado = esperadoEnCajon(cuadre.efectivoCentimos, montos.fondo);
  const datos = datosParaToqui(cuadre, montos.contado, calcularDiferencia(esperado, montos.contado), montos.fondo);
  const respuesta = await preguntarAClaude({
    instrucciones: INSTRUCCIONES,
    mensajes: [{ rol: "usuario", texto: mensajeParaToqui(datos) }],
    esfuerzo: "low",
    pensar: false, // explicar números ya calculados no necesita razonar
    maxTokens: MAX_TOKENS,
    uso: { restauranteId: acceso.restauranteId, usuarioId: acceso.usuarioId, funcion: FUNCION_USO },
    respuestaSimulada: respuestaSimulada(datos),
  });
  if (!respuesta.ok) return { ok: false, mensaje: respuesta.motivo };

  const inventadas = cifrasInventadas(respuesta.texto, datos);
  if (inventadas.length) {
    // Solo la cantidad: nunca el texto de la respuesta ni los datos.
    console.error(JSON.stringify({ evento: "ia-cifras", funcion: FUNCION_USO, inventadas: inventadas.length }));
    return { ok: true, texto: MENSAJE_CIFRAS, verificada: false, simulada: respuesta.simulada };
  }
  return { ok: true, texto: respuesta.texto, verificada: true, simulada: respuesta.simulada };
}
