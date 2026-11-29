import "server-only";
import { elegibles, esquemaEleccion, leerEleccion, NINGUNO } from "../../components/toqui/tutorial/logica";
import type { Tutorial } from "../../components/toqui/tutorial/tipos";
import { preguntarAClaude } from "./claude";
import type { UsoIA } from "./reglas";

// US-154: Claude SOLO entiende qué tutorial se pide. Responde con salida estructurada un id de la
// lista fija (enum) o «ninguno»; los pasos están escritos en código y Claude nunca los genera.
// Sirve para cualquier panel: recibe la lista de tutoriales de ese panel.

export const MAX_TOKENS_ELECCION = 60;

/** Instrucciones fijas por panel (la lista no cambia, así quedan en caché). */
export function instruccionesEleccion(tutoriales: readonly Tutorial[]): string {
  const lista = elegibles(tutoriales).map((t) => `- ${t.id}: ${t.nombre} (pantalla ${t.grupo})`).join("\n");
  return `Eres el clasificador de tutoriales de Toqui, el asistente de AlToque (pedidos por QR para restaurantes).
Lee la pregunta del usuario y decide si pide aprender a HACER una de estas tareas en la pantalla:
${lista}

Responde solo con el id de la tarea que pide. Si pide otra cosa (cifras, opiniones, una tarea que no está en la lista)
o no estás seguro, responde "${NINGUNO}". Nunca inventes un id.`;
}

/**
 * Devuelve el id del tutorial que pide la pregunta o null. Una sola llamada barata (Haiku, esfuerzo low).
 * En modo simulado (pruebas) responde «ninguno» y sigue el flujo normal.
 */
export async function elegirTutorialConClaude(pregunta: string, tutoriales: readonly Tutorial[], uso: UsoIA): Promise<string | null> {
  if (elegibles(tutoriales).length === 0) return null;
  const respuesta = await preguntarAClaude({
    instrucciones: instruccionesEleccion(tutoriales),
    mensajes: [{ rol: "usuario", texto: pregunta }],
    maxTokens: MAX_TOKENS_ELECCION,
    esfuerzo: "low",
    formato: { esquema: esquemaEleccion(tutoriales) },
    respuestaSimulada: JSON.stringify({ tutorial: NINGUNO }),
    uso,
  });
  if (!respuesta.ok) return null;
  const id = leerEleccion(respuesta.texto, tutoriales); // id inventado o JSON roto = «ninguno»
  return id === NINGUNO ? null : id;
}
