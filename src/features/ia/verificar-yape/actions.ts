"use server";

import { obtenerSesion } from "../../auth/sesion";
import { ROLES_POR_PANEL } from "../../auth/permisos";
import { membresiaDelPanel } from "../../auth/membresias";
import { esUuid } from "../../mesero/solicitud-asistida";
import type { CuentaACobrar } from "../../pago-cierre/pago-logica";
import { preguntarAClaude } from "../claude";
import { MAX_BYTES_IMAGEN, TIPOS_IMAGEN, imagenValida, type ImagenIA } from "../reglas";
import { estadoCapturaCliente, tipoDeBytes } from "./captura-cliente-logica";
import { bytesCapturaCliente, capturaCliente, operacionYaUsada, saldoDeCuenta, titularDelYape, yapePendiente } from "./datos";
import {
  ESQUEMA_LECTURA, FUNCION_USO, INSTRUCCIONES, LECTURA_VACIA, MAX_TOKENS, MENSAJE_SIN_IA, PREGUNTA,
  compararCaptura, leerRespuesta, respuestaSimulada, type LecturaCaptura, type Veredicto,
} from "./reglas";

// US-166: se sube la captura RECORTADA de Yape; Claude solo la lee y la comparación es sin IA.
// La imagen vive solo en memoria durante esta llamada: no se guarda en la base ni en storage
// y no se escribe en ningún log. Nada de aquí registra ni confirma un pago: eso lo hace la
// persona con su botón de siempre.
//
// Tres usos del mismo componente:
// - COBRO (caja, rol CASHIER): compara con el saldo de una cuenta abierta.
// - PAGO (Cuentas del admin, OWNER o ADMIN): compara con un Yape «Por verificar» ya registrado.
// - CAPTURA (caja y Cuentas del admin): compara con la captura que subió el cliente (US-102).

export type RespuestaVerificarYape =
  | { ok: true; lectura: LecturaCaptura; veredicto: Veredicto; simulada: boolean }
  | { ok: false; codigo: "FORBIDDEN" | "CUENTA" | "IMAGEN" | "SIN_IA"; mensaje: string; lectura: LecturaCaptura };

export type RespuestaCapturaCliente =
  | { ok: true; imagen: ImagenIA; billetera: "Yape" | "Plin" }
  | { ok: false; codigo: "FORBIDDEN" | "NO_DISPONIBLE" | "ERROR"; mensaje: string };

const MENSAJE_SIN_PERMISO = "No tienes permiso para verificar capturas de Yape.";
const MENSAJE_CUENTA = "Esta cuenta o pago no está pendiente en tu restaurante.";
const MENSAJE_IMAGEN = "Sube una captura PNG, JPG o WEBP de hasta 4 MB.";
const MENSAJE_CAPTURA_NO_DISPONIBLE = "Esta captura ya fue verificada o ya no está disponible.";

type Objetivo =
  | { modo: "COBRO"; cuenta: CuentaACobrar }
  | { modo: "PAGO"; pagoId: string }
  | { modo: "CAPTURA"; capturaId: string };
const ROLES_CAPTURA = ["CASHIER", "OWNER", "ADMIN"] as const;
const ROLES: Record<Objetivo["modo"], readonly string[]> = {
  COBRO: ROLES_POR_PANEL.caja, PAGO: ROLES_POR_PANEL.admin, CAPTURA: ROLES_CAPTURA,
};

const fallo = (codigo: Extract<RespuestaVerificarYape, { ok: false }>["codigo"], mensaje: string): RespuestaVerificarYape =>
  ({ ok: false, codigo, mensaje, lectura: LECTURA_VACIA });

/** Rol y restaurante salen de la SESIÓN, nunca del navegador. */
async function membresiaCon(roles: readonly string[]) {
  const sesion = await obtenerSesion();
  const membresia = membresiaDelPanel(sesion, roles);
  return sesion && membresia ? { restauranteId: membresia.restaurantId, usuarioId: sesion.usuario.id } : null;
}

function leerObjetivo(datos: FormData): Objetivo | null {
  const modo = datos.get("modo") ?? "COBRO";
  if (modo === "PAGO") {
    const pagoId = datos.get("pagoId");
    return typeof pagoId === "string" && esUuid(pagoId) ? { modo, pagoId } : null;
  }
  if (modo === "CAPTURA") {
    const capturaId = datos.get("capturaId");
    return typeof capturaId === "string" && esUuid(capturaId) ? { modo, capturaId } : null;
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

type Meta = {
  centimos: number;
  etiqueta: "cuenta" | "pago registrado" | "esperado";
  referencia: string | null;
  excluir: string | undefined;
  imagenRepetida: boolean;
};

/** Lo que debería decir la captura, SIEMPRE desde la base. «PROHIBIDA» = de otro restaurante. */
async function esperado(restauranteId: string, objetivo: Objetivo): Promise<Meta | null | "PROHIBIDA"> {
  if (objetivo.modo === "COBRO") {
    const saldo = await saldoDeCuenta(restauranteId, objetivo.cuenta);
    return saldo === null ? null : { centimos: saldo, etiqueta: "cuenta", referencia: null, excluir: undefined, imagenRepetida: false };
  }
  if (objetivo.modo === "PAGO") {
    const pago = await yapePendiente(restauranteId, objetivo.pagoId);
    return pago && { centimos: pago.montoCentimos, etiqueta: "pago registrado", referencia: pago.referencia, excluir: objetivo.pagoId, imagenRepetida: false };
  }
  const captura = await capturaCliente(objetivo.capturaId);
  const estado = estadoCapturaCliente(captura, restauranteId, Date.now());
  if (estado === "PROHIBIDA") return "PROHIBIDA";
  if (estado !== "OK" || !captura) return null;
  return {
    centimos: Math.round(Number(captura.expected_amount) * 100), etiqueta: "esperado", referencia: null, excluir: undefined,
    imagenRepetida: captura.duplicate,
  };
}

/**
 * US-166: la captura que subió el cliente, para abrirla en el recortador. Se descarga en el
 * servidor (bucket privado) y va al navegador en base64: así el canvas puede recortarla (una URL
 * firmada de otro dominio lo bloquearía). La imagen completa NUNCA va a la IA: solo el recorte.
 */
export async function cargarCapturaClienteAction(capturaId: unknown): Promise<RespuestaCapturaCliente> {
  const acceso = await membresiaCon(ROLES_CAPTURA);
  if (!acceso) return { ok: false, codigo: "FORBIDDEN", mensaje: MENSAJE_SIN_PERMISO };
  if (typeof capturaId !== "string" || !esUuid(capturaId)) return { ok: false, codigo: "NO_DISPONIBLE", mensaje: MENSAJE_CAPTURA_NO_DISPONIBLE };
  try {
    const captura = await capturaCliente(capturaId);
    const estado = estadoCapturaCliente(captura, acceso.restauranteId, Date.now());
    if (estado === "PROHIBIDA") return { ok: false, codigo: "FORBIDDEN", mensaje: MENSAJE_SIN_PERMISO };
    if (estado !== "OK" || !captura) return { ok: false, codigo: "NO_DISPONIBLE", mensaje: MENSAJE_CAPTURA_NO_DISPONIBLE };
    const bytes = await bytesCapturaCliente(captura.storage_path);
    const tipo = tipoDeBytes(bytes);
    if (!tipo || bytes.length > MAX_BYTES_IMAGEN) return { ok: false, codigo: "ERROR", mensaje: "No se pudo abrir esta captura." };
    return { ok: true, imagen: { tipo, base64: Buffer.from(bytes).toString("base64") }, billetera: captura.wallet === "PLIN" ? "Plin" : "Yape" };
  } catch {
    return { ok: false, codigo: "ERROR", mensaje: "No se pudo abrir esta captura. Intenta de nuevo." };
  }
}

export async function verificarCapturaYapeAction(datos: FormData): Promise<RespuestaVerificarYape> {
  if (!(datos instanceof FormData)) return fallo("IMAGEN", MENSAJE_IMAGEN);
  const objetivo = leerObjetivo(datos);

  const acceso = await membresiaCon(ROLES[objetivo?.modo ?? "COBRO"]);
  if (!acceso) return fallo("FORBIDDEN", MENSAJE_SIN_PERMISO);
  if (!objetivo) return fallo("CUENTA", MENSAJE_CUENTA);
  const { restauranteId } = acceso;

  let meta: Awaited<ReturnType<typeof esperado>>;
  let titular: string | null;
  try {
    [meta, titular] = await Promise.all([esperado(restauranteId, objetivo), titularDelYape(restauranteId)]);
  } catch {
    return fallo("SIN_IA", MENSAJE_SIN_IA);
  }
  if (meta === "PROHIBIDA") return fallo("FORBIDDEN", MENSAJE_SIN_PERMISO);
  if (!meta) return fallo("CUENTA", objetivo.modo === "CAPTURA" ? MENSAJE_CAPTURA_NO_DISPONIBLE : MENSAJE_CUENTA);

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
    uso: { restauranteId, usuarioId: acceso.usuarioId, funcion: FUNCION_USO },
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
    titular, operacionRepetida, imagenRepetida: meta.imagenRepetida, ahora,
  });
  return { ok: true, lectura, veredicto, simulada: respuesta.simulada };
}
