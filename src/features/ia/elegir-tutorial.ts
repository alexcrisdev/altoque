import "server-only";
import { elegibles, esquemaEleccion, leerEleccion, NINGUNO } from "../../components/toqui/tutorial/logica";
import type { Tutorial } from "../../components/toqui/tutorial/tipos";
import { preguntarAClaude } from "./claude";
import type { UsoIA } from "./reglas";

// US-154: Claude SOLO entiende qué tutorial se pide. Responde con salida estructurada un id de la
// lista fija (enum) o «ninguno»; los pasos están escritos en código y Claude nunca los genera.
// Sirve para cualquier panel: recibe la lista de tutoriales de ese panel.

export const MAX_TOKENS_ELECCION = 60;

/**
 * Instrucciones fijas por panel: solo dependen de la lista escrita en código (nada de fechas ni de
 * la pregunta), así son idénticas en cada llamada y quedan en caché.
 */
export function instruccionesEleccion(tutoriales: readonly Tutorial[]): string {
  const lista = elegibles(tutoriales)
    .map((t) => `- ${t.id}: ${t.nombre} (pantalla ${t.grupo}).${t.descripcion ? ` ${t.descripcion}` : ""}`)
    .join("\n");
  return `Eres el clasificador de tutoriales de Toqui, el asistente de AlToque (pedidos por QR para restaurantes).
Lee la pregunta del dueño o administrador y decide si quiere aprender a HACER una de estas tareas en la pantalla.
Cada tarea dice qué logra y ejemplos de cómo la pediría alguien con sus propias palabras:
${lista}

Elige la tarea aunque la pregunta use otras palabras, si lo que quiere lograr es eso.
Responde "${NINGUNO}" si pide cifras o resultados (ventas, cuánto queda, qué se vendió), opiniones de clientes,
una tarea que no está en la lista, o si no estás seguro. Responde solo con el id. Nunca inventes un id.`;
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
