// US-155: lo que Claude recibe para explicar el Dashboard y la clave con la que se guarda el
// resumen. Lógica pura (las pruebas la importan). La base y el código calculan TODOS los
// números; Claude solo los explica. Solo montos, conteos y nombres de platos: sin clientes,
// sin personal y sin mesas con nombre.
import type { DatosDashboard } from "../../dashboard/dashboard";
import { indicePico, METODOS_DASHBOARD, porcentajes, variacion, type Valor } from "../../dashboard/dashboard-logica";
import { fechaLegible, nombreAnterior, type Periodo } from "../../dashboard/periodo-logica";

export const FUNCION_RESUMEN = "resumen-dashboard";
// El texto pide máximo 80 palabras (~120 tokens). Se pide SIN razonamiento interno (pensar: false):
// en las pruebas reales el razonamiento se comía el tope (con 300 no escribió nada; con 600, a medias).
export const MAX_TOKENS_RESUMEN = 400;
export const VIGENCIA_HOY_S = 30 * 60; // Hoy (y fechas que incluyen hoy): 30 minutos
export const TEXTO_SIN_VENTAS = "Aún no hay ventas confirmadas en este período, así que todavía no hay nada que resumir.";
export const RESUMEN_SIMULADO = "Resumen simulado (modo prueba: no se llamó a Claude). Tus ventas, tu pico y tus platos aparecen aquí explicados en 3 o 4 frases.";

const soles = (centimos: number) => `S/ ${(centimos / 100).toFixed(2)}`;
const NOMBRE_METODO = { CASH: "efectivo", YAPE: "yape", CARD: "tarjeta" } as const;

type Datos = Pick<DatosDashboard, "ventas" | "pedidos" | "ticket" | "satisfaccion" | "cocinaMin" | "serie" | "top" | "menos" | "metodos"> & {
  enVivo: { alertas: { texto: string }[] } | null;
};

/** ¿Hay algo que explicar? Sin ventas confirmadas no se llama a Claude. */
export function hayDatos(d: Pick<Datos, "ventas">): boolean {
  return (d.ventas.actual ?? 0) > 0;
}

function indicador(v: Valor, formato: (n: number) => string | number, menosEsMejor = false) {
  if (v.actual === null) return undefined; // dato que falta: no se manda (Claude no lo menciona)
  const cambio = variacion(v, menosEsMejor);
  return {
    actual: formato(v.actual),
    ...(v.anterior !== null ? { anterior: formato(v.anterior) } : {}),
    ...(cambio.estado === "sin-comparacion" ? {} : { variacion_pct: cambio.estado === "baja" ? -cambio.pct : cambio.pct }),
  };
}

/** Los números del período, ya calculados, en un objeto chico para el mensaje. */
export function datosParaResumen(periodo: Periodo, d: Datos): Record<string, unknown> {
  const pico = indicePico(d.serie.puntos);
  const pct = d.metodos ? porcentajes(d.metodos) : null;
  const datos: Record<string, unknown> = {
    periodo: periodo.corte
      ? `hoy hasta las ${periodo.corte.hora}`
      : periodo.desde === periodo.hasta ? `el ${fechaLegible(periodo.desde)}` : `del ${fechaLegible(periodo.desde)} al ${fechaLegible(periodo.hasta)}`,
    comparado_con: periodo.corte ? `ayer hasta las ${periodo.corte.hora}` : nombreAnterior(periodo),
    ventas: indicador(d.ventas, soles),
    pedidos: indicador(d.pedidos, (n) => n),
    ticket_promedio: indicador(d.ticket, soles),
    satisfaccion_estrellas: indicador(d.satisfaccion, (n) => n),
    tiempo_cocina_min: indicador(d.cocinaMin, (n) => n, true),
    ...(pico !== null ? { [d.serie.tipo === "hora" ? "hora_pico" : "dia_pico"]: { cuando: d.serie.puntos[pico].detalle, ventas: soles(d.serie.puntos[pico].valor) } } : {}),
    ...(d.top.length ? { mas_vendidos: d.top.map((p) => ({ plato: p.nombre, unidades: p.unidades })) } : {}),
    ...(d.menos.length ? { menos_vendidos: d.menos.map((p) => ({ plato: p.nombre, unidades: p.unidades })) } : {}),
    ...(d.metodos && pct ? { pagos: Object.fromEntries(METODOS_DASHBOARD.map((m) => [NOMBRE_METODO[m], `${soles(d.metodos![m])} (${pct[m]} %)`])) } : {}),
    ...(d.enVivo?.alertas.length ? { alertas: d.enVivo.alertas.slice(0, 5).map((a) => a.texto) } : {}),
  };
  return Object.fromEntries(Object.entries(datos).filter(([, v]) => v !== undefined));
}

export function mensajeResumen(datos: Record<string, unknown>): string {
  return `Datos del período (calculados por el sistema):\n${JSON.stringify(datos)}\n\nEscribe el resumen.`;
}

/**
 * Clave del resumen guardado: restaurante + período. Hoy (o fechas que incluyen hoy): se guarda
 * 30 minutos. Un período cerrado no cambia: se guarda una vez (hasta que alguien toque
 * «Actualizar resumen»). La etiqueta permite borrar solo ese resumen.
 */
export function claveResumen(restauranteId: string, periodo: Periodo): { partes: string[]; etiqueta: string; vigencia: number | false } {
  const clave = periodo.tipo === "hoy" ? `hoy:${periodo.hoy}` : `${periodo.desde}:${periodo.hasta}${periodo.cerrado ? "" : ":abierto"}`;
  return {
    partes: [FUNCION_RESUMEN, restauranteId, clave],
    etiqueta: `${FUNCION_RESUMEN}:${restauranteId}:${clave}`,
    vigencia: periodo.cerrado ? false : VIGENCIA_HOY_S,
  };
}
