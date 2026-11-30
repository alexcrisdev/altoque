// US-155: el período del Dashboard (Hoy en vivo, 7 días, 30 días o fechas elegidas), siempre en
// hora de Lima, con el período anterior del mismo largo para comparar. Lógica pura: sin base ni
// "@/" (la importan las pruebas unitarias).
import { corteComparacion } from "./panel-vivo-logica";
import { sumarDias } from "./sugerencia-stock-logica";
import { validarRango } from "./ventas-logica";

export type TipoPeriodo = "hoy" | "7d" | "30d" | "rango";
export type Rango = { desde: string; hasta: string };

export type Periodo = Rango & {
  tipo: TipoPeriodo;
  dias: number;
  anterior: Rango;
  /** Hoy: corte «hasta esta hora» de hoy y de ayer (para comparar a la misma hora). */
  corte: { actualUtc: string; anteriorUtc: string; hora: string } | null;
  /** true si ya terminó (no incluye hoy): sus números no cambian. */
  cerrado: boolean;
  hoy: string;
};

export const MAX_DIAS_RANGO = 90;
export const OPCIONES_PERIODO: readonly { valor: TipoPeriodo; texto: string }[] = [
  { valor: "hoy", texto: "Hoy" },
  { valor: "7d", texto: "7 días" },
  { valor: "30d", texto: "30 días" },
  { valor: "rango", texto: "Elegir fechas" },
];

const UN_DIA_MS = 86_400_000;
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / UN_DIA_MS) + 1;
}

function anteriorDe(r: Rango): Rango {
  const dias = diasEntre(r.desde, r.hasta);
  return { desde: sumarDias(r.desde, -dias), hasta: sumarDias(r.desde, -1) };
}

function cerradoHasta(dias: number, hoy: string): Rango {
  // 7 y 30 días son días COMPLETOS: terminan ayer (así sus números ya no cambian).
  const hasta = sumarDias(hoy, -1);
  return { desde: sumarDias(hasta, -(dias - 1)), hasta };
}

const valorUnico = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export type ResultadoPeriodo =
  | { ok: true; periodo: Periodo }
  | { ok: false; error: string; desde: string; hasta: string; hoy: string };

/** Lee el período de la URL: ?periodo=7d|30d o ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD. Sin nada: Hoy. */
export function leerPeriodo(
  parametros: Record<string, string | string[] | undefined>,
  ahora: number = Date.now(),
): ResultadoPeriodo {
  const c = corteComparacion(ahora);
  const hoy = c.hoy;
  const desdeUrl = valorUnico(parametros.desde);
  const hastaUrl = valorUnico(parametros.hasta);
  const tipoUrl = valorUnico(parametros.periodo);

  if (desdeUrl !== undefined || hastaUrl !== undefined) {
    const desde = desdeUrl ?? "";
    const hasta = hastaUrl ?? "";
    const error = validarRango(desde, hasta)
      ?? (hasta > hoy ? "La fecha Hasta no puede ser posterior a hoy." : null)
      ?? (diasEntre(desde, hasta) > MAX_DIAS_RANGO ? `Elige como máximo ${MAX_DIAS_RANGO} días.` : null);
    if (error) return { ok: false, error, desde, hasta, hoy };
    return {
      ok: true,
      periodo: {
        tipo: "rango", desde, hasta, dias: diasEntre(desde, hasta), anterior: anteriorDe({ desde, hasta }),
        corte: null, cerrado: hasta < hoy, hoy,
      },
    };
  }

  if (tipoUrl === "7d" || tipoUrl === "30d") {
    const dias = tipoUrl === "7d" ? 7 : 30;
    const rango = cerradoHasta(dias, hoy);
    return { ok: true, periodo: { tipo: tipoUrl, ...rango, dias, anterior: anteriorDe(rango), corte: null, cerrado: true, hoy } };
  }

  return {
    ok: true,
    periodo: {
      tipo: "hoy", desde: hoy, hasta: hoy, dias: 1, anterior: { desde: c.ayer, hasta: c.ayer },
      corte: { actualUtc: c.corteHoyUtc, anteriorUtc: c.corteAyerUtc, hora: c.horaCorte },
      cerrado: false, hoy,
    },
  };
}

/** La parte de la URL de un período (para enlaces, el CSV y la redirección de /admin/reportes). */
export function consultaPeriodo(p: Pick<Periodo, "tipo" | "desde" | "hasta">): string {
  if (p.tipo === "hoy") return "";
  if (p.tipo === "rango") return `?desde=${p.desde}&hasta=${p.hasta}`;
  return `?periodo=${p.tipo}`;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
/** "2026-11-28" → "28 nov". */
export function fechaLegible(fecha: string): string {
  const [, m, d] = fecha.split("-");
  return `${Number(d)} ${MESES[Number(m) - 1]}`;
}

/** Texto bajo el selector: qué días mira y con qué compara. */
export function textoAlcance(p: Periodo): string {
  if (p.corte) return `Hoy hasta las ${p.corte.hora}, comparado con ayer a la misma hora · se actualiza solo`;
  const rango = p.desde === p.hasta ? `El ${fechaLegible(p.desde)}` : `Del ${fechaLegible(p.desde)} al ${fechaLegible(p.hasta)}`;
  const previo = p.anterior.desde === p.anterior.hasta
    ? `el ${fechaLegible(p.anterior.desde)}`
    : `del ${fechaLegible(p.anterior.desde)} al ${fechaLegible(p.anterior.hasta)}`;
  return `${rango} · comparado con ${previo}${p.cerrado ? "" : " · incluye hoy"}`;
}

/** Cómo se nombra el período anterior en las flechas ▲▼. */
export function nombreAnterior(p: Periodo): string {
  if (p.tipo === "hoy") return "ayer";
  if (p.tipo === "7d") return "los 7 días previos";
  if (p.tipo === "30d") return "los 30 días previos";
  return "el período anterior";
}

// ── US-155: datos guardados de períodos cerrados ──────────────────────────────────────

/** Etiqueta de la caché del Dashboard de un restaurante (se borra al cancelar o devolver). */
export const etiquetaDashboard = (restauranteId: string) => `dashboard:${restauranteId}`;

export type ClaveDashboard = { restauranteId: string; tipo: "7d" | "30d" | "rango"; desde: string; hasta: string; etiqueta: string };

/**
 * Solo los períodos CERRADOS (7 días, 30 días o fechas que terminan antes de hoy) se guardan: sus
 * números ya no cambian. Hoy y las fechas que incluyen hoy siguen en vivo (null = no guardar).
 * La clave es restaurante + tipo + rango.
 */
export function claveDashboard(restauranteId: string, periodo: Periodo): ClaveDashboard | null {
  if (periodo.tipo === "hoy" || !periodo.cerrado || periodo.hasta >= periodo.hoy) return null;
  return { restauranteId, tipo: periodo.tipo, desde: periodo.desde, hasta: periodo.hasta, etiqueta: etiquetaDashboard(restauranteId) };
}

/** Rehace un período cerrado desde su clave (dentro de la caché no se usa «ahora»). */
export function periodoCerrado(tipo: ClaveDashboard["tipo"], desde: string, hasta: string): Periodo {
  return {
    tipo, desde, hasta, dias: diasEntre(desde, hasta), anterior: anteriorDe({ desde, hasta }),
    corte: null, cerrado: true, hoy: sumarDias(hasta, 1),
  };
}
