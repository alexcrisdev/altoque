"use server";

import { obtenerSesion } from "../../auth/sesion";
import { ROLES_POR_PANEL } from "../../auth/permisos";
import { esUuid } from "../../mesero/solicitud-asistida";
import type { CuentaACobrar } from "../../pago-cierre/pago-logica";
import { preguntarAClaude } from "../claude";
import { MAX_BYTES_IMAGEN, TIPOS_IMAGEN, imagenValida, type ImagenIA } from "../reglas";
import { operacionYaUsada, saldoDeCuenta } from "./datos";
import {
  ESQUEMA_LECTURA, FUNCION_USO, INSTRUCCIONES, LECTURA_VACIA, MAX_TOKENS, MENSAJE_SIN_IA, PREGUNTA,
  compararCaptura, leerRespuesta, respuestaSimulada, type LecturaCaptura, type Veredicto,
} from "./reglas";

// US-166: la caja sube la captura RECORTADA de Yape; Claude solo la lee y la comparación es
// sin IA. La imagen vive solo en memoria durante esta llamada: no se guarda en la base ni en
// storage. Nada de aquí registra ni confirma un pago: eso lo hace la caja con su botón.

export type RespuestaVerificarYape =
  | { ok: true; lectura: LecturaCaptura; veredicto: Veredicto; simulada: boolean }
  | { ok: false; codigo: "FORBIDDEN" | "CUENTA" | "IMAGEN" | "SIN_IA"; mensaje: string; lectura: LecturaCaptura };

const MENSAJE_SIN_PERMISO = "Solo caja puede verificar capturas de Yape.";
const MENSAJE_CUENTA = "Esta cuenta no está abierta en tu restaurante.";
const MENSAJE_IMAGEN = "Sube una captura PNG, JPG o WEBP de hasta 2 MB.";

const fallo = (codigo: Extract<RespuestaVerificarYape, { ok: false }>["codigo"], mensaje: string): RespuestaVerificarYape =>
  ({ ok: false, codigo, mensaje, lectura: LECTURA_VACIA });

function leerCuenta(datos: FormData): CuentaACobrar | null {
  const tipo = datos.get("tipo");
  const id = datos.get("id");
  if ((tipo !== "MESA" && tipo !== "PARA_LLEVAR") || typeof id !== "string" || !esUuid(id)) return null;
  return { tipo, id };
}

async function leerImagen(datos: FormData): Promise<ImagenIA | null> {
  const archivo = datos.get("captura");
  if (!(archivo instanceof Blob) || archivo.size === 0 || archivo.size > MAX_BYTES_IMAGEN) return null;
  if (!(TIPOS_IMAGEN as readonly string[]).includes(archivo.type)) return null;
  const imagen = { tipo: archivo.type as ImagenIA["tipo"], base64: Buffer.from(await archivo.arrayBuffer()).toString("base64") };
  return imagenValida(imagen) ? imagen : null; // también revisa que el contenido sea de ese tipo
}

export async function verificarCapturaYapeAction(datos: FormData): Promise<RespuestaVerificarYape> {
  // Rol y restaurante salen de la SESIÓN, nunca del navegador.
  const sesion = await obtenerSesion();
  const membresia = sesion?.membresias.find((m) => ROLES_POR_PANEL.caja.includes(m.rol));
  if (!sesion || !membresia) return fallo("FORBIDDEN", MENSAJE_SIN_PERMISO);
  if (!(datos instanceof FormData)) return fallo("IMAGEN", MENSAJE_IMAGEN);

  const cuenta = leerCuenta(datos);
  if (!cuenta) return fallo("CUENTA", MENSAJE_CUENTA);
  const restauranteId = membresia.restaurantId;

  let saldoCentimos: number | null;
  try {
    saldoCentimos = await saldoDeCuenta(restauranteId, cuenta);
  } catch {
    return fallo("SIN_IA", MENSAJE_SIN_IA);
  }
  if (saldoCentimos === null) return fallo("CUENTA", MENSAJE_CUENTA);

  const imagen = await leerImagen(datos);
  if (!imagen) return fallo("IMAGEN", MENSAJE_IMAGEN);

  const ahora = Date.now();
  const respuesta = await preguntarAClaude({
    instrucciones: INSTRUCCIONES,
    mensajes: [{ rol: "usuario", texto: PREGUNTA }],
    imagen,
    formato: { esquema: ESQUEMA_LECTURA },
    esfuerzo: "low",
    maxTokens: MAX_TOKENS,
    uso: { restauranteId, usuarioId: sesion.usuario.id, funcion: FUNCION_USO },
    respuestaSimulada: respuestaSimulada(saldoCentimos, imagen.base64, ahora),
  });
  if (!respuesta.ok) return fallo("SIN_IA", `${MENSAJE_SIN_IA} (${respuesta.motivo})`);

  const lectura = leerRespuesta(respuesta.texto);
  let operacionRepetida = false;
  if (lectura.numeroOperacion) {
    try {
      operacionRepetida = await operacionYaUsada(restauranteId, lectura.numeroOperacion);
    } catch {
      return fallo("SIN_IA", MENSAJE_SIN_IA);
    }
  }
  const veredicto = compararCaptura({ lectura, saldoCentimos, operacionRepetida, ahora });
  return { ok: true, lectura, veredicto, simulada: respuesta.simulada };
}
