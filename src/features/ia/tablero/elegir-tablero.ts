import "server-only";
import { preguntarAClaude } from "../claude";
import type { UsoIA } from "../reglas";
import type { IdTarjeta } from "../../dashboard/tarjetas";
import {
  ESQUEMA_TABLERO, FUNCION_TABLERO, instruccionesTablero, leerPropuesta, MAX_TOKENS_TABLERO, mensajeTablero,
  RESPUESTA_SIMULADA_TABLERO,
} from "./logica";

// US-155 (Dashboard personalizable): cuando las palabras clave no alcanzan, Claude elige tarjetas.
// Salida estructurada: SOLO ids del catálogo (enum) y una frase corta. Sin razonamiento interno
// (pensar: false), esfuerzo low, ~200 tokens. Solo se mandan ids y nombres de tarjetas, sin datos
// del restaurante ni de personas. Respeta el límite de uso de IA. null = no hay propuesta.
const INSTRUCCIONES = instruccionesTablero();

export async function elegirTableroConClaude(
  pedido: string, actuales: readonly IdTarjeta[], uso: Omit<UsoIA, "funcion">,
): Promise<{ tarjetas: IdTarjeta[]; motivo: string } | null> {
  const r = await preguntarAClaude({
    instrucciones: INSTRUCCIONES,
    mensajes: [{ rol: "usuario", texto: mensajeTablero(pedido, actuales) }],
    maxTokens: MAX_TOKENS_TABLERO,
    esfuerzo: "low",
    pensar: false,
    formato: { esquema: ESQUEMA_TABLERO as unknown as Record<string, unknown> },
    uso: { ...uso, funcion: FUNCION_TABLERO },
    respuestaSimulada: RESPUESTA_SIMULADA_TABLERO,
  });
  return r.ok ? leerPropuesta(r.texto) : null;
}
