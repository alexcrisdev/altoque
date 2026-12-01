// US-157: lista compacta de pedidos del admin (lógica pura, sin Supabase): período, estado,
// búsqueda por mesa, método de pago y cómo se muestra la boleta. Se prueba sola.
import type { EstadoPedido } from "./estados";
import type { Modalidad } from "./modalidad";

// ── Período (hora de Lima, UTC-5 todo el año) ───────────────────────────────────────────

export type PeriodoPedidos = "hoy" | "ayer" | "7d" | "30d";
export const PERIODOS: { valor: PeriodoPedidos; texto: string }[] = [
  { valor: "hoy", texto: "Hoy" },
  { valor: "ayer", texto: "Ayer" },
  { valor: "7d", texto: "Últimos 7 días" },
  { valor: "30d", texto: "Últimos 30 días" },
];

/** Lo que viene en la URL (?periodo=…). Cualquier otra cosa = «hoy». */
export function leerPeriodo(valor: unknown): PeriodoPedidos {
  return PERIODOS.some((p) => p.valor === valor) ? (valor as PeriodoPedidos) : "hoy";
}

const DIA_MS = 86_400_000;
const LIMA_MS = 5 * 3_600_000;

/** Medianoche de Lima del día de `ahora`, en ISO (UTC). */
function inicioDiaLima(ahora: Date): number {
  const enLima = ahora.getTime() - LIMA_MS;
  return Math.floor(enLima / DIA_MS) * DIA_MS + LIMA_MS;
}

/** Rango [desde, hasta) del período, para la consulta a la base. */
export function rangoPeriodo(periodo: PeriodoPedidos, ahora: Date): { desde: string; hasta: string } {
  const hoy = inicioDiaLima(ahora);
  const manana = hoy + DIA_MS;
  const desde = { hoy, ayer: hoy - DIA_MS, "7d": hoy - 6 * DIA_MS, "30d": hoy - 29 * DIA_MS }[periodo];
  const hasta = periodo === "ayer" ? hoy : manana;
  return { desde: new Date(desde).toISOString(), hasta: new Date(hasta).toISOString() };
}

// ── Estado ──────────────────────────────────────────────────────────────────────────────

export type GrupoEstado = "Todos" | "En curso" | "Entregados" | "Cancelados";
export const GRUPOS: GrupoEstado[] = ["Todos", "En curso", "Entregados", "Cancelados"];

export function grupoDeEstado(estado: EstadoPedido): Exclude<GrupoEstado, "Todos"> {
  return estado === "DELIVERED" ? "Entregados" : estado === "CANCELLED" ? "Cancelados" : "En curso";
}

// ── Fila de la tabla ────────────────────────────────────────────────────────────────────

export type MetodoPago = "CASH" | "YAPE" | "CARD";
const ETIQUETA_METODO: Record<MetodoPago, string> = { CASH: "Efectivo", YAPE: "Yape", CARD: "Tarjeta" };

export type PagoPedido = { orderId: string | null; sesionId: string | null; metodo: MetodoPago; estado: "PENDING" | "CONFIRMED" | "FAILED" };
export type BoletaPedido = {
  orderId: string | null; sesionId: string | null;
  serie: string; numero: number; estado: "PENDIENTE" | "EMITIDO" | "ERROR"; pdfUrl: string | null; prueba: boolean;
};
export type PedidoBase = {
  id: string; numero: number; fecha: string | null; creadoEn: string; modalidad: Modalidad; estado: EstadoPedido;
  mesaNumero: number | null; nombre: string | null; telefono: string | null;
  totalCentimos: number; unidades: number; sesionId: string | null;
};
export type FilaPedido = PedidoBase & { pago: string; boleta: VistaBoleta };

/**
 * Cómo se pagó: los métodos confirmados (en mesa, los de toda su cuenta). Un Yape anotado y sin
 * confirmar = «Por verificar». Sin pagos = «Por cobrar» (o «—» si se canceló).
 */
export function textoPago(pagos: readonly PagoPedido[], estado: EstadoPedido): string {
  const confirmados = [...new Set(pagos.filter((p) => p.estado === "CONFIRMED").map((p) => ETIQUETA_METODO[p.metodo]))];
  if (confirmados.length) return confirmados.join(" + ");
  if (pagos.some((p) => p.estado === "PENDING")) return "Por verificar";
  return estado === "CANCELLED" ? "—" : "Por cobrar";
}

export type VistaBoleta =
  | { tipo: "enlace"; texto: string; url: string; prueba: boolean }
  | { tipo: "texto"; texto: "En proceso" | "Con error" | "—" };

/** EMITIDO → enlace al PDF (solo https); PENDIENTE → «En proceso»; ERROR → «Con error»; sin boleta → «—». */
export function vistaBoleta(boleta: BoletaPedido | null | undefined): VistaBoleta {
  if (!boleta) return { tipo: "texto", texto: "—" };
  if (boleta.estado === "PENDIENTE") return { tipo: "texto", texto: "En proceso" };
  if (boleta.estado === "ERROR") return { tipo: "texto", texto: "Con error" };
  const url = enlaceSeguro(boleta.pdfUrl);
  if (!url) return { tipo: "texto", texto: "Con error" }; // emitida pero sin un PDF https: no se enlaza
  return { tipo: "enlace", texto: `Ver boleta PDF (${boleta.serie}-${boleta.numero})`, url, prueba: boleta.prueba };
}

/** Solo enlaces https bien formados (nunca javascript:, http: ni rutas). */
export function enlaceSeguro(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Une cada pedido con sus pagos y su boleta: para llevar por pedido; en mesa, por la cuenta (sesión). */
export function armarFilas(pedidos: readonly PedidoBase[], pagos: readonly PagoPedido[], boletas: readonly BoletaPedido[]): FilaPedido[] {
  const delPedido = <T extends { orderId: string | null; sesionId: string | null }>(lista: readonly T[], p: PedidoBase) =>
    lista.filter((x) => (x.orderId !== null && x.orderId === p.id) || (p.sesionId !== null && x.sesionId === p.sesionId));
  return pedidos.map((p) => ({ ...p, pago: textoPago(delPedido(pagos, p), p.estado), boleta: vistaBoleta(delPedido(boletas, p)[0]) }));
}

// ── Filtros de la pantalla ──────────────────────────────────────────────────────────────

/** «5» o «mesa 5» → esa mesa; «llevar», «para llevar» o «mostrador» → pedidos para llevar. */
export function coincideBusqueda(p: Pick<PedidoBase, "mesaNumero" | "modalidad" | "nombre">, texto: string): boolean {
  const t = texto.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/^mesa\s*/, "");
  if (!t) return true;
  if (/^\d+$/.test(t)) return p.mesaNumero === Number(t);
  if ("para llevar".includes(t) || "mostrador".startsWith(t)) return p.modalidad === "TAKEAWAY";
  return !!p.nombre && p.nombre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(t);
}

export function filtrarPedidos<P extends Pick<PedidoBase, "estado" | "mesaNumero" | "modalidad" | "nombre" | "creadoEn">>(
  pedidos: readonly P[],
  filtro: { grupo: GrupoEstado; busqueda: string },
): P[] {
  return pedidos
    .filter((p) => coincideBusqueda(p, filtro.busqueda) && (filtro.grupo === "Todos" || grupoDeEstado(p.estado) === filtro.grupo))
    .sort((a, b) => Date.parse(b.creadoEn) - Date.parse(a.creadoEn));
}

/** Cuántos pedidos hay en cada chip (con la búsqueda aplicada). */
export function contarPorGrupo(pedidos: readonly Pick<PedidoBase, "estado" | "mesaNumero" | "modalidad" | "nombre">[], busqueda: string): Record<GrupoEstado, number> {
  const base = pedidos.filter((p) => coincideBusqueda(p, busqueda));
  return {
    Todos: base.length,
    "En curso": base.filter((p) => grupoDeEstado(p.estado) === "En curso").length,
    Entregados: base.filter((p) => grupoDeEstado(p.estado) === "Entregados").length,
    Cancelados: base.filter((p) => grupoDeEstado(p.estado) === "Cancelados").length,
  };
}
