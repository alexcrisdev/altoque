"use server";

import { obtenerSesion } from "../../auth/sesion";
import { ROLES_POR_PANEL } from "../../auth/permisos";
import { esUuid } from "../../mesero/solicitud-asistida";
import type { CuentaACobrar } from "../../pago-cierre/pago-logica";
import { preguntarAClaude } from "../claude";
import { MAX_BYTES_IMAGEN, TIPOS_IMAGEN, imagenValida, type ImagenIA } from "../reglas";
import { operacionYaUsada, saldoDeCuenta, titularDelYape, yapePendiente } from "./datos";
import {
  ESQUEMA_LECTURA, FUNCION_USO, INSTRUCCIONES, LECTURA_VACIA, MAX_TOKENS, MENSAJE_SIN_IA, PREGUNTA,
  compararCaptura, leerRespuesta, respuestaSimulada, type LecturaCaptura, type Veredicto,
} from "./reglas";

// US-166: se sube la captura RECORTADA de Yape; Claude solo la lee y la comparación es sin IA.
// La imagen vive solo en memoria durante esta llamada: no se guarda en la base ni en storage
// y no se escribe en ningún log. Nada de aquí registra ni confirma un pago: eso lo hace la
// persona con su botón de siempre.
//
// Dos usos del mismo componente:
// - COBRO (caja, rol CASHIER): compara con el saldo de una cuenta abierta.
// - PAGO (Cuentas del admin, OWNER o ADMIN): compara con un Yape «Por verificar» ya registrado.

export type RespuestaVerificarYape =
  | { ok: true; lectura: LecturaCaptura; veredicto: Veredicto; simulada: boolean }
  | { ok: false; codigo: "FORBIDDEN" | "CUENTA" | "IMAGEN" | "SIN_IA"; mensaje: string; lectura: LecturaCaptura };

const MENSAJE_SIN_PERMISO = "No tienes permiso para verificar capturas de Yape.";
const MENSAJE_CUENTA = "Esta cuenta o pago no está pendiente en tu restaurante.";
const MENSAJE_IMAGEN = "Sube una captura PNG, JPG o WEBP de hasta 4 MB.";

type Objetivo = { modo: "COBRO"; cuenta: CuentaACobrar } | { modo: "PAGO"; pagoId: string };
const ROLES: Record<Objetivo["modo"], readonly string[]> = { COBRO: ROLES_POR_PANEL.caja, PAGO: ROLES_POR_PANEL.admin };

const fallo = (codigo: Extract<RespuestaVerificarYape, { ok: false }>["codigo"], mensaje: string): RespuestaVerificarYape =>
  ({ ok: false, codigo, mensaje, lectura: LECTURA_VACIA });

function leerObjetivo(datos: FormData): Objetivo | null {
  const modo = datos.get("modo") ?? "COBRO";
  if (modo === "PAGO") {
    const pagoId = datos.get("pagoId");
    return typeof pagoId === "string" && esUuid(pagoId) ? { modo, pagoId } : null;
  }
  if (modo !== "COBRO") return null;
  const tipo = datos.get("tipo");
  const id = datos.get("id");
  if ((tipo !== "MESA" && tipo !== "PARA_LLEVAR") || typeof id !== "string" || !esUuid(id)) return null;
  return { modo, cuenta: { tipo, id } };
}

async function leerImagen(datos: FormData): Promise<ImagenIA | null> {
  const archivo = datos.get("captura");
  if (!(archivo instanceof Blob) || archivo.size === 0 || archivo.size > MAX_BYTES_IMAGEN) return null;
  if (!(TIPOS_IMAGEN as readonly string[]).includes(archivo.type)) return null;
  const imagen = { tipo: archivo.type as ImagenIA["tipo"], base64: Buffer.from(await archivo.arrayBuffer()).toString("base64") };
  return imagenValida(imagen) ? imagen : null; // también revisa que el contenido sea de ese tipo
}

/** Lo que debería decir la captura, siempre desde la base. */
async function esperado(restauranteId: string, objetivo: Objetivo) {
  if (objetivo.modo === "COBRO") {
    const saldo = await saldoDeCuenta(restauranteId, objetivo.cuenta);
    return saldo === null ? null : { centimos: saldo, etiqueta: "cuenta" as const, referencia: null, excluir: undefined };
  }
  const pago = await yapePendiente(restauranteId, objetivo.pagoId);
  return pago && { centimos: pago.montoCentimos, etiqueta: "pago registrado" as const, referencia: pago.referencia, excluir: objetivo.pagoId };
}

export async function verificarCapturaYapeAction(datos: FormData): Promise<RespuestaVerificarYape> {
  if (!(datos instanceof FormData)) return fallo("IMAGEN", MENSAJE_IMAGEN);
  const objetivo = leerObjetivo(datos);

  // Rol y restaurante salen de la SESIÓN, nunca del navegador.
  const sesion = await obtenerSesion();
  const roles = ROLES[objetivo?.modo ?? "COBRO"];
  const membresia = sesion?.membresias.find((m) => roles.includes(m.rol));
  if (!sesion || !membresia) return fallo("FORBIDDEN", MENSAJE_SIN_PERMISO);
  if (!objetivo) return fallo("CUENTA", MENSAJE_CUENTA);
  const restauranteId = membresia.restaurantId;

  let meta: Awaited<ReturnType<typeof esperado>>;
  let titular: string | null;
  try {
    [meta, titular] = await Promise.all([esperado(restauranteId, objetivo), titularDelYape(restauranteId)]);
  } catch {
    return fallo("SIN_IA", MENSAJE_SIN_IA);
  }
  if (!meta) return fallo("CUENTA", MENSAJE_CUENTA);

  const imagen = await leerImagen(datos);
  if (!imagen) return fallo("IMAGEN", MENSAJE_IMAGEN);

  const ahora = Date.now();
  const respuesta = await preguntarAClaude({
    instrucciones: INSTRUCCIONES,
    mensajes: [{ rol: "usuario", texto: PREGUNTA }],
    imagen,
    formato: { esquema: ESQUEMA_LECTURA },
    esfuerzo: "low",
    pensar: false, // leer una captura no necesita razonar: todo el tope queda para la respuesta
    maxTokens: MAX_TOKENS,
    uso: { restauranteId, usuarioId: sesion.usuario.id, funcion: FUNCION_USO },
    respuestaSimulada: respuestaSimulada(meta.centimos, titular, imagen.base64, ahora),
  });
  if (!respuesta.ok) return fallo("SIN_IA", `${MENSAJE_SIN_IA} (${respuesta.motivo})`);

  const lectura = leerRespuesta(respuesta.texto);
  let operacionRepetida = false;
  if (lectura.numeroOperacion) {
    try {
      operacionRepetida = await operacionYaUsada(restauranteId, lectura.numeroOperacion, meta.excluir);
    } catch {
      return fallo("SIN_IA", MENSAJE_SIN_IA);
    }
  }
  const veredicto = compararCaptura({
    lectura, esperadoCentimos: meta.centimos, etiquetaEsperado: meta.etiqueta, operacionRegistrada: meta.referencia,
    titular, operacionRepetida, ahora,
  });
  return { ok: true, lectura, veredicto, simulada: respuesta.simulada };
}
