"use server";

import { obtenerSesion } from "@/features/auth/sesion";
import type { MensajeToqui, RespuestaToqui } from "@/components/toqui/historial";
import { preguntarAClaude } from "../claude";
import { consultarEstadoMesas } from "./datos";
import { textoEstadoMesas } from "./logica";

export async function preguntarAToquiMesero(mensajes: MensajeToqui[]): Promise<RespuestaToqui> {
  try {
    const sesion = await obtenerSesion();
    const membresia = sesion?.membresias.find((m) => m.rol === "WAITER" && m.restaurantId);
    if (!sesion || !membresia) return { ok: false, motivo: "Solo el mesero puede consultar sus mesas." };
    const ultimo = Array.isArray(mensajes) ? mensajes.at(-1) : null;
    if (!ultimo || ultimo.rol !== "usuario" || typeof ultimo.texto !== "string" || !ultimo.texto.trim() || ultimo.texto.length > 500)
      return { ok: false, motivo: "Escribe una pregunta de hasta 500 caracteres." };

    const resumen = textoEstadoMesas(await consultarEstadoMesas(membresia.restaurantId));
    const respuesta = await preguntarAClaude({
      instrucciones: "Eres Toqui, asistente del mesero. Escribe una frase breve para presentar el estado de las mesas. No inventes datos ni des instrucciones de modificar operaciones.",
      mensajes: [{ rol: "usuario", texto: `Presenta este estado actual sin repetirlo: ${resumen}` }],
      respuestaSimulada: "Este es el estado actual de tus mesas:", maxTokens: 100, pensar: false,
      uso: { restauranteId: membresia.restaurantId, usuarioId: sesion.usuario.id, funcion: "toqui-mesero" },
    });
    if (!respuesta.ok) return { ok: false, motivo: `${respuesta.motivo}. Puedes consultar la lista de mesas del panel.` };
    return { ok: true, texto: `${respuesta.texto}\n\n${resumen}` };
  } catch {
    return { ok: false, motivo: "No pude consultar las mesas ahora. Puedes usar la lista del panel." };
  }
}
