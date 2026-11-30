import "server-only";

import { crearClienteServidor } from "../../lib/supabase/server";
import type { MetodoPago } from "../pago-cierre/cuenta-logica";
import {
  armarAlertas, masVendidos, menosVendidos, MINUTOS_DEMORA, serieDias, serieHoras,
  type Alerta, type Ranking, type Serie, type Valor,
} from "./dashboard-logica";
import { mesas, pagosDelRango, pedidosDelRango, stock, type Cliente } from "./panel-vivo";
import { ventasPorHora, type EstadoMesa } from "./panel-vivo-logica";
import { ConsultaPedidosDePruebaError, esPedidoDePrueba, obtenerIdsPedidosDePrueba } from "./pedidos-de-prueba";
import type { Periodo, Rango } from "./periodo-logica";
import { TODAS_LAS_CONSULTAS, type GrupoConsulta } from "./tarjetas";
import { obtenerSatisfaccion } from "./satisfaccion";
import { obtenerTendencias } from "./tendencias";
import { obtenerTiemposCocina } from "./tiempos-cocina";
import type { ResumenTiempos } from "./tiempos-cocina-logica";
import { calcularResumenVentas } from "./ventas-logica";

// US-155: los números del Dashboard único para cualquier período. Reutiliza las MISMAS
// consultas del panel en vivo (US-099) y de Reportes: solo pagos confirmados, sin pedidos de
// prueba (US-111) y sin importes de pedidos cancelados (US-112). Sesión del usuario (RLS).

export type DatosDashboard = {
  ventas: Valor;
  pedidos: Valor;
  ticket: Valor;
  satisfaccion: Valor;
  cocinaMin: Valor;
  serie: Serie;
  top: Ranking;
  menos: Ranking;
  metodos: Record<MetodoPago, number> | null;
  /** Tiempos de cocina del período: etapas (mediana y P90), por plato, por día y por franja (sección plegada). */
  tiempos: ResumenTiempos | null;
  /** Solo en Hoy. */
  enVivo: { mesas: { id: string; numero: number; estado: EstadoMesa }[]; alertas: Alerta[] } | null;
  /** Secciones que no se pudieron leer (se muestran como «—», no tumban la pantalla). */
  fallas: string[];
};

const TODOS_LOS_PLATOS = 500;

type Resumen = { ventas: number; ticket: number; porMetodo: Record<MetodoPago, number>; pagos: Awaited<ReturnType<typeof pagosDelRango>> };

async function resumenPagos(supabase: Cliente, restauranteId: string, r: Rango, ids: ReadonlySet<string>, corte?: string): Promise<Resumen> {
  const pagos = await pagosDelRango(supabase, restauranteId, r.desde, r.hasta, ids, corte);
  const resumen = calcularResumenVentas(pagos);
  return { ventas: resumen.ventasCentimos, ticket: resumen.ticketPromedioCentimos, porMetodo: resumen.porMetodo, pagos };
}

async function cocinaMin(supabase: Cliente, restauranteId: string, r: Rango, ids: ReadonlySet<string>, corte?: string) {
  const tiempos = await obtenerTiemposCocina(restauranteId, r.desde, r.hasta, ids, corte, supabase);
  return { min: tiempos.total ? Math.round(tiempos.total.promedioMs / 60_000) : null, tiempos };
}

export async function estrellas(supabase: Cliente, restauranteId: string, r: Rango, ids: ReadonlySet<string>, corte?: string) {
  const { servicio } = await obtenerSatisfaccion(restauranteId, r.desde, r.hasta, ids, corte, supabase);
  return servicio === null ? null : Math.round(servicio * 10) / 10;
}

async function productosActivos(supabase: Cliente, restauranteId: string) {
  const { data, error } = await supabase.from("products").select("id, name")
    .eq("restaurant_id", restauranteId).eq("active", true).order("name").limit(TODOS_LOS_PLATOS)
    .overrideTypes<{ id: string; name: string }[], { merge: false }>();
  if (error) throw new Error("productos");
  return data.map((p) => ({ id: p.id, nombre: p.name }));
}

// Hoy: Yape por verificar y pedidos que llevan más de MINUTOS_DEMORA en cocina.
async function pendientesHoy(supabase: Cliente, restauranteId: string, ids: ReadonlySet<string>, ahora: number) {
  const limite = new Date(ahora - MINUTOS_DEMORA * 60_000).toISOString();
  const [yape, demorados] = await Promise.all([
    supabase.from("payments").select("id", { count: "exact", head: true })
      .eq("restaurant_id", restauranteId).eq("method", "YAPE").eq("status", "PENDING"),
    supabase.from("orders").select("id").eq("restaurant_id", restauranteId)
      .in("status", ["ACCEPTED", "IN_PROGRESS"]).lt("created_at", limite).limit(200)
      .overrideTypes<{ id: string }[], { merge: false }>(),
  ]);
  if (yape.error || demorados.error) throw new Error("pendientes");
  return { yape: yape.count ?? 0, demorados: demorados.data.filter((p) => !esPedidoDePrueba(p.id, ids)).length };
}

// `cliente`: sin él, la sesión del usuario (RLS). La versión guardada de períodos cerrados
// (dashboard-guardado.ts) pasa el cliente del servidor porque una caché no puede leer cookies;
// todas las consultas filtran por este restaurante, que siempre viene de requerirPanel.
export async function obtenerDashboard(
  restauranteId: string, periodo: Periodo, ahora = Date.now(), cliente?: Cliente,
  // US-155 (personalizable): solo se consulta lo que piden las tarjetas visibles.
  grupos: ReadonlySet<GrupoConsulta> = TODAS_LAS_CONSULTAS,
): Promise<DatosDashboard> {
  if (!restauranteId.trim()) throw new Error("Restaurante inválido.");
  const supabase = cliente ?? await crearClienteServidor();
  const enHoy = periodo.tipo === "hoy";
  const pide = (g: GrupoConsulta) => grupos.has(g) && (g !== "vivo" || enHoy);
  // Sin ninguna consulta (por ejemplo, solo el mapa de calor) ni siquiera se buscan los pedidos de prueba.
  const algo = [...grupos].some(pide);
  const ids = algo ? await obtenerIdsPedidosDePrueba(supabase, restauranteId) : new Set<string>();
  const actual: Rango = { desde: periodo.desde, hasta: periodo.hasta };
  const corteActual = periodo.corte?.actualUtc;
  const corteAnterior = periodo.corte?.anteriorUtc;
  const fallas: string[] = [];

  // Una sección que falla queda en null y la pantalla muestra «—».
  async function seguro<T>(nombre: string, tarea: () => Promise<T>): Promise<T | null> {
    try {
      return await tarea();
    } catch (error) {
      if (error instanceof ConsultaPedidosDePruebaError) throw error;
      console.error(JSON.stringify({ evento: "error", origen: `dashboard:${nombre}` }));
      fallas.push(nombre);
      return null;
    }
  }

  const [pagos, pagosAntes, pedidos, pedidosAntes, cocina, cocinaAntes, sat, satAntes, tendencias, activos, vivo, alertasStock, pendientes] =
    await Promise.all([
      pide("ventas") ? seguro("ventas", () => resumenPagos(supabase, restauranteId, actual, ids, corteActual)) : null,
      pide("ventas") ? seguro("ventas-anterior", () => resumenPagos(supabase, restauranteId, periodo.anterior, ids, corteAnterior)) : null,
      pide("pedidos") ? seguro("pedidos", () => pedidosDelRango(supabase, restauranteId, actual.desde, actual.hasta, ids, corteActual)) : null,
      pide("pedidos") ? seguro("pedidos-anterior", () => pedidosDelRango(supabase, restauranteId, periodo.anterior.desde, periodo.anterior.hasta, ids, corteAnterior)) : null,
      // Sin corte en el período actual: nada termina «después de ahora» y así vienen las etapas.
      pide("cocina") ? seguro("cocina", () => cocinaMin(supabase, restauranteId, actual, ids)) : null,
      pide("cocina") ? seguro("cocina-anterior", () => cocinaMin(supabase, restauranteId, periodo.anterior, ids, corteAnterior)) : null,
      pide("satisfaccion") ? seguro("satisfaccion", () => estrellas(supabase, restauranteId, actual, ids, corteActual)) : null,
      pide("satisfaccion") ? seguro("satisfaccion-anterior", () => estrellas(supabase, restauranteId, periodo.anterior, ids, corteAnterior)) : null,
      pide("platos") ? seguro("platos", () => obtenerTendencias(restauranteId, actual.desde, actual.hasta, ids, TODOS_LOS_PLATOS, supabase)) : null,
      pide("platos") ? seguro("productos", () => productosActivos(supabase, restauranteId)) : null,
      pide("vivo") ? seguro("mesas", () => mesas(supabase, restauranteId, ids)) : null,
      pide("vivo") ? seguro("stock", () => stock(restauranteId, periodo.hoy)) : null,
      pide("vivo") ? seguro("alertas", () => pendientesHoy(supabase, restauranteId, ids, ahora)) : null,
    ]);

  const serie = enHoy
    ? serieHoras(ventasPorHora(pagos?.pagos ?? []))
    : serieDias(pagos?.pagos ?? [], actual.desde, actual.hasta);

  return {
    ventas: { actual: pagos?.ventas ?? null, anterior: pagosAntes?.ventas ?? null },
    pedidos: { actual: pedidos, anterior: pedidosAntes },
    // Sin cuentas pagadas no hay ticket que comparar (no es S/ 0).
    ticket: { actual: pagos && pagos.ventas > 0 ? pagos.ticket : null, anterior: pagosAntes && pagosAntes.ventas > 0 ? pagosAntes.ticket : null },
    satisfaccion: { actual: sat, anterior: satAntes },
    cocinaMin: { actual: cocina?.min ?? null, anterior: cocinaAntes?.min ?? null },
    serie,
    top: tendencias ? masVendidos(tendencias.productos) : [],
    menos: tendencias && activos ? menosVendidos(activos, tendencias.productos) : [],
    metodos: pagos?.porMetodo ?? null,
    tiempos: cocina?.tiempos ?? null,
    enVivo: pide("vivo")
      ? {
          mesas: vivo?.mesas ?? [],
          alertas: armarAlertas({
            agotados: alertasStock?.agotados ?? [],
            stockBajo: alertasStock?.bajo ?? [],
            demorados: pendientes?.demorados ?? 0,
            yapePorVerificar: pendientes?.yape ?? 0,
            esperandoPago: vivo?.esperandoPago ?? 0,
          }),
        }
      : null,
    fallas,
  };
}
