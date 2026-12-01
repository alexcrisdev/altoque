// US-155 (Dashboard personalizable): Toqui arma el tablero. Lógica pura (las pruebas la importan).
// Primero palabras clave (gratis); si no alcanzan, Claude elige SOLO ids del catálogo (enum).
// La IA propone y la persona confirma con «Aplicar»: aquí nada se guarda.
import {
  COMPLETO, esIdTarjeta, IDS_TARJETAS, tarjeta, TARJETAS, VISTAS_RAPIDAS, type IdTarjeta, type IdVista,
} from "../../dashboard/tarjetas";

export const FUNCION_TABLERO = "toqui-tablero";
export const MAX_TOKENS_TABLERO = 200;
export const MENSAJE_SIN_PROPUESTA = "Puedes elegir tus tarjetas en ⚙ Personalizar.";

export const normalizar = (texto: string) =>
  ` ${texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim()} `;

const tiene = (t: string, palabras: readonly string[]) => palabras.some((p) => t.includes(` ${p} `));
const QUITAR = ["quita", "quitame", "quitar", "oculta", "ocultame", "ocultar", "saca", "sacame", "sacar", "elimina", "borra"];
const AGREGAR = ["agrega", "agregame", "agregar", "anade", "anademe", "pon", "ponme", "suma", "activa"];
const ARMAR = ["arma", "armame", "armar", "personaliza", "personalizame", "organiza", "configura", "cambia", "acomoda"];
const MOSTRAR = ["muestra", "muestrame", "mostrar", "deja", "dejame", "ver", "veo", "quiero"];
const TABLERO = ["dashboard", "tablero", "tarjeta", "tarjetas", "panel", "pantalla"];
const SOLO = ["solo", "solamente", "unicamente"];

/** Palabras con que se nombra cada vista rápida (sin tildes). */
const NOMBRES_VISTA: Readonly<Record<IdVista, readonly string[]>> = {
  completo: ["completo", "todo", "todas"],
  ventas: ["ventas"],
  cocina: ["cocina"],
  clientes: ["clientes"],
};

type Modo = "quitar" | "agregar" | "armar";

/** ¿Pide cambiar su tablero? («¿cómo personalizo…?» es una pregunta: va al tutorial, no aquí). */
export function modoTablero(texto: string): Modo | null {
  const t = normalizar(texto);
  if (tiene(t, ["como", "donde", "puedo"]) && !tiene(t, SOLO)) return null;
  const nombraAlgo = tiene(t, TABLERO) || mencionadas(t, "tarjetas-primero").length > 0;
  if (tiene(t, QUITAR) && nombraAlgo) return "quitar";
  if (tiene(t, AGREGAR) && tiene(t, TABLERO)) return "agregar";
  if (tiene(t, ARMAR) && tiene(t, TABLERO)) return "armar";
  if (tiene(t, SOLO) && tiene(t, MOSTRAR) && nombraAlgo) return "armar";
  return null;
}

/** Tarjetas que nombra el texto (vistas rápidas o tarjetas), sin repetidos. */
function mencionadas(t: string, orden: "vistas-primero" | "tarjetas-primero"): IdTarjeta[] {
  let resto = t;
  const elegidas: IdTarjeta[] = [];
  const agregar = (ids: readonly IdTarjeta[]) => { for (const id of ids) if (!elegidas.includes(id)) elegidas.push(id); };
  const buscarVistas = () => {
    for (const v of VISTAS_RAPIDAS) {
      const nombre = NOMBRES_VISTA[v.id].find((n) => resto.includes(` ${n} `));
      if (nombre) { agregar(v.tarjetas); resto = resto.replace(` ${nombre} `, " "); }
    }
  };
  const buscarTarjetas = (soloVariasPalabras: boolean) => {
    // Sinónimos más largos primero («tiempo de cocina» antes que «cocina»).
    const sinonimos = TARJETAS.flatMap((x) => x.sinonimos.map((s) => ({ id: x.id as IdTarjeta, s })))
      .filter(({ s }) => !soloVariasPalabras || s.includes(" "))
      .sort((a, b) => b.s.length - a.s.length);
    for (const { id, s } of sinonimos) {
      if (resto.includes(` ${s} `)) { agregar([id]); resto = resto.replace(` ${s} `, " "); }
    }
  };
  // Siempre primero los nombres de varias palabras («tiempo de cocina» no es la vista «Cocina»).
  buscarTarjetas(true);
  if (orden === "vistas-primero") { buscarVistas(); buscarTarjetas(false); } else { buscarTarjetas(false); buscarVistas(); }
  return elegidas;
}

/**
 * Propuesta sin IA, por palabras clave. null = no se entendió (se le pregunta a Claude).
 * «quita X» → lo actual sin X · «agrega X al dashboard» → lo actual + X · «muéstrame solo ventas y
 * cocina» / «arma mi dashboard para la cocina» → esas vistas y tarjetas.
 */
export function propuestaPorClaves(texto: string, actuales: readonly IdTarjeta[]): IdTarjeta[] | null {
  const modo = modoTablero(texto);
  if (!modo) return null;
  const t = normalizar(texto);
  if (modo === "quitar") {
    const quitar = mencionadas(t, "tarjetas-primero");
    if (!quitar.length) return null;
    const quedan = actuales.filter((id) => !quitar.includes(id));
    return quedan.length && quedan.length < actuales.length ? quedan : null;
  }
  if (modo === "agregar") {
    const sumar = mencionadas(t, "tarjetas-primero").filter((id) => !actuales.includes(id));
    return sumar.length ? [...actuales, ...sumar] : null;
  }
  const elegidas = mencionadas(t, "vistas-primero");
  return elegidas.length ? elegidas : null;
}

export function textoPropuesta(ids: readonly IdTarjeta[], motivo?: string): string {
  const lista = ids.length === COMPLETO.length ? "el Dashboard completo" : ids.map((id) => tarjeta(id).nombre).join(", ");
  return `Te propongo: ${lista}.${motivo ? ` ${motivo}` : ""} ¿Lo aplico?`;
}

// ── Claude (salida estructurada) ──────────────────────────────────────────────────────

/** Esquema: SOLO ids del catálogo (enum) y una frase corta. */
export const ESQUEMA_TABLERO = {
  type: "object",
  properties: {
    tarjetas: { type: "array", items: { type: "string", enum: [...IDS_TARJETAS] } },
    motivo: { type: "string" },
  },
  required: ["tarjetas", "motivo"],
  additionalProperties: false,
} as const;

/** Instrucciones fijas (en caché de Anthropic): el catálogo y las vistas. Sin datos del restaurante. */
export function instruccionesTablero(): string {
  const catalogo = TARJETAS.map((x) => `- ${x.id}: ${x.nombre}. ${x.descripcion}${x.soloHoy ? " (solo en Hoy)" : ""}`).join("\n");
  const vistas = VISTAS_RAPIDAS.filter((v) => v.id !== "completo").map((v) => `- ${v.nombre}: ${v.tarjetas.join(", ")}`).join("\n");
  return `Armas el Dashboard de un restaurante en AlToque eligiendo tarjetas de un catálogo fijo.
Catálogo (id: nombre y para qué sirve):
${catalogo}
Vistas rápidas de referencia:
${vistas}
Reglas:
- Devuelve SOLO ids del catálogo, en el orden en que conviene verlas (lo más importante primero), entre 1 y 16.
- Si el pedido dice «quita» u «oculta», parte de las tarjetas actuales y saca esas; si dice «agrega», súmalas.
- "motivo": una frase de máximo 15 palabras, en español sencillo, que explique la elección.
- Si el pedido no tiene que ver con elegir tarjetas del Dashboard, devuelve "tarjetas": [] .`;
}

export function mensajeTablero(pedido: string, actuales: readonly IdTarjeta[]): string {
  return `Tarjetas actuales: ${actuales.join(", ")}\nPedido: ${pedido}`;
}

export const RESPUESTA_SIMULADA_TABLERO = JSON.stringify({
  tarjetas: ["ventas", "pedidos", "grafico", "tiempo-cocina"],
  motivo: "Para ver ventas y cocina de un vistazo.",
});

/** Lee la respuesta de Claude: ids fuera del catálogo o repetidos se descartan; vacía = null. */
export function leerPropuesta(texto: string): { tarjetas: IdTarjeta[]; motivo: string } | null {
  try {
    const valor = JSON.parse(texto) as { tarjetas?: unknown; motivo?: unknown };
    const tarjetas = Array.isArray(valor.tarjetas) ? [...new Set(valor.tarjetas.filter(esIdTarjeta))] : [];
    if (!tarjetas.length) return null;
    const motivo = typeof valor.motivo === "string" ? valor.motivo.trim().slice(0, 160) : "";
    return { tarjetas, motivo };
  } catch {
    return null;
  }
}
