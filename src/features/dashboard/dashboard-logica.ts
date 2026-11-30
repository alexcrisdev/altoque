// US-155: cálculos puros del Dashboard único (sin base ni "@/": los usan las pruebas).
import type { MetodoPago } from "../pago-cierre/cuenta-logica";
import { fechaLegible } from "./periodo-logica";
import type { ProductoMasVendido } from "./tendencias-logica";

// ── Comparación con el período anterior ────────────────────────────────────────────────

export type Valor = { actual: number | null; anterior: number | null };
export type Variacion =
  | { estado: "sin-comparacion" }
  | { estado: "igual"; pct: 0 }
  | { estado: "sube" | "baja"; pct: number; bueno: boolean };

/**
 * ▲▼ y % frente al período anterior del mismo largo. Sin dato actual, sin dato anterior o con
 * el anterior en 0 no se puede comparar: «sin comparación». En tiempo de cocina bajar es bueno.
 */
export function variacion(v: Valor, menosEsMejor = false): Variacion {
  const ok = (n: number | null): n is number => n !== null && Number.isFinite(n);
  if (!ok(v.actual) || !ok(v.anterior) || v.anterior === 0) return { estado: "sin-comparacion" };
  const pct = Math.round(((v.actual - v.anterior) / Math.abs(v.anterior)) * 100);
  if (pct === 0) return { estado: "igual", pct: 0 };
  const sube = pct > 0;
  return { estado: sube ? "sube" : "baja", pct: Math.abs(pct), bueno: menosEsMejor ? !sube : sube };
}

export function textoVariacion(v: Variacion, anterior: string): string {
  if (v.estado === "sin-comparacion") return "Sin comparación";
  if (v.estado === "igual") return `Igual que ${anterior}`;
  return `${v.estado === "sube" ? "▲" : "▼"} ${v.pct} % vs. ${anterior}`;
}

// ── Gráfico ────────────────────────────────────────────────────────────────────────────

export type Punto = { etiqueta: string; detalle: string; valor: number };
export type Serie = { tipo: "hora" | "dia"; puntos: Punto[] };

/** Ventas por hora (24 posiciones en céntimos) → barras de 8:00 a 22:00, o más si hubo ventas fuera. */
export function serieHoras(porHora: readonly number[]): Serie {
  const conVenta = porHora.flatMap((v, h) => (v > 0 ? [h] : []));
  const inicio = Math.min(8, conVenta[0] ?? 8);
  const fin = Math.max(22, conVenta[conVenta.length - 1] ?? 22);
  const puntos: Punto[] = [];
  for (let h = inicio; h <= fin; h++) {
    puntos.push({ etiqueta: String(h), detalle: `${h}:00 a ${h + 1}:00`, valor: porHora[h] ?? 0 });
  }
  return { tipo: "hora", puntos };
}

const DIA_SEMANA = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const fechaLima = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" });

/** Ventas confirmadas por día de Lima, con todos los días del rango (los días sin venta en 0). */
export function serieDias(
  pagos: readonly { confirmed_at: string | null; amount: number | string; status: string }[],
  desde: string,
  hasta: string,
): Serie {
  const porDia = new Map<string, number>();
  for (const pago of pagos) {
    if (pago.status !== "CONFIRMED" || !pago.confirmed_at) continue;
    const ms = Date.parse(pago.confirmed_at);
    const monto = Math.round(Number(pago.amount) * 100);
    if (!Number.isFinite(ms) || !Number.isFinite(monto) || monto <= 0) continue;
    const dia = fechaLima.format(new Date(ms));
    porDia.set(dia, (porDia.get(dia) ?? 0) + monto);
  }
  const puntos: Punto[] = [];
  for (let ms = Date.parse(`${desde}T12:00:00Z`); ms <= Date.parse(`${hasta}T12:00:00Z`); ms += 86_400_000) {
    const dia = new Date(ms).toISOString().slice(0, 10);
    puntos.push({
      etiqueta: String(Number(dia.slice(8))),
      detalle: `${DIA_SEMANA[new Date(ms).getUTCDay()]} ${fechaLegible(dia)}`,
      valor: porDia.get(dia) ?? 0,
    });
  }
  return { tipo: "dia", puntos };
}

/** Índice de la barra más alta (la primera si empatan); null si no hubo ventas. */
export function indicePico(puntos: readonly Punto[]): number | null {
  let mejor: number | null = null;
  puntos.forEach((p, i) => {
    if (p.valor > 0 && (mejor === null || p.valor > puntos[mejor].valor)) mejor = i;
  });
  return mejor;
}

// ── Platos ─────────────────────────────────────────────────────────────────────────────

export type Ranking = { nombre: string; unidades: number }[];
export const TOP = 5;

export function masVendidos(vendidos: readonly ProductoMasVendido[]): Ranking {
  return vendidos.filter((p) => p.unidades > 0).slice(0, TOP).map((p) => ({ nombre: p.nombre, unidades: p.unidades }));
}

/** Los 5 menos vendidos entre los productos ACTIVOS (incluye los que no se vendieron: 0 u.). */
export function menosVendidos(
  activos: readonly { id: string; nombre: string }[],
  vendidos: readonly ProductoMasVendido[],
): Ranking {
  const unidades = new Map(vendidos.map((p) => [p.productId, p.unidades]));
  return activos
    .map((p) => ({ nombre: p.nombre, unidades: unidades.get(p.id) ?? 0 }))
    .sort((a, b) => a.unidades - b.unidades || a.nombre.localeCompare(b.nombre, "es"))
    .slice(0, TOP);
}

// ── Hoy: alertas y mesas ───────────────────────────────────────────────────────────────

export type Alerta = { tono: "aviso" | "peligro"; texto: string };
export const MINUTOS_DEMORA = 20;

export function armarAlertas(d: {
  agotados: readonly string[];
  stockBajo: readonly { nombre: string; quedan: number }[];
  demorados: number;
  yapePorVerificar: number;
  esperandoPago: number;
}): Alerta[] {
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  return [
    ...(d.yapePorVerificar > 0 ? [{ tono: "aviso" as const, texto: `${plural(d.yapePorVerificar, "Yape", "Yape")} por verificar en caja` }] : []),
    ...(d.demorados > 0 ? [{ tono: "peligro" as const, texto: `${plural(d.demorados, "pedido demorado", "pedidos demorados")} (más de ${MINUTOS_DEMORA} min en cocina)` }] : []),
    ...(d.esperandoPago > 0 ? [{ tono: "aviso" as const, texto: `${plural(d.esperandoPago, "pedido espera", "pedidos esperan")} pago` }] : []),
    ...d.agotados.map((n) => ({ tono: "peligro" as const, texto: `Agotado: ${n}` })),
    ...d.stockBajo.map((p) => ({ tono: "aviso" as const, texto: `Stock bajo: ${p.nombre} (quedan ${p.quedan})` })),
  ];
}

export type EstadoMesaVivo = "LIBRE" | "OCUPADA" | "ESPERA_PAGO";
export function contarMesas(mesas: readonly { estado: EstadoMesaVivo }[]): Record<EstadoMesaVivo, number> {
  const cuenta: Record<EstadoMesaVivo, number> = { LIBRE: 0, OCUPADA: 0, ESPERA_PAGO: 0 };
  for (const m of mesas) cuenta[m.estado]++;
  return cuenta;
}

// ── Métodos de pago ────────────────────────────────────────────────────────────────────

export const METODOS_DASHBOARD: readonly MetodoPago[] = ["CASH", "YAPE", "CARD"];
export function porcentajes(porMetodo: Record<MetodoPago, number>): Record<MetodoPago, number> {
  const total = METODOS_DASHBOARD.reduce((s, m) => s + porMetodo[m], 0);
  const pct = (m: MetodoPago) => (total ? Math.round((porMetodo[m] / total) * 100) : 0);
  return { CASH: pct("CASH"), YAPE: pct("YAPE"), CARD: pct("CARD") };
}
