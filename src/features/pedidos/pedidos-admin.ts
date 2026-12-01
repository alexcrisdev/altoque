import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { Modalidad } from "./modalidad";
import type { EstadoPedido } from "./estados";
import type { BoletaPedido, PagoPedido, PedidoBase } from "./pedidos-lista-logica";
import { leerPorIds, sinRepetidos, type PaginaPorIds } from "./lectura-por-lotes";

export type PedidoAdmin = {
  id: string;
  numero: number; // US-105: número del día
  fecha?: string | null; // US-105: día (Lima) al que pertenece ese número
  creadoEn: string;
  modalidad: Modalidad;
  estado: EstadoPedido;
  mesaNumero: number | null;
  nombre: string | null;
  telefono: string | null;
};

export type PedidoConItems = PedidoAdmin & {
  totalCentimos: number;
  items: import("./modificacion").ItemModificable[];
};

export async function obtenerDetallePedido(restauranteId: string, pedidoId: string): Promise<PedidoConItems | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("orders")
    .select("id, order_number, daily_number, business_date, created_at, modality, status, customer_name, customer_phone, total, dining_tables(number), order_items(id, product_name, quantity, unit_price, observation)")
    .eq("restaurant_id", restauranteId)
    .eq("id", pedidoId)
    .maybeSingle()
    .overrideTypes<{
      id: string; order_number: number; daily_number?: number | null; business_date?: string | null; created_at: string; modality: Modalidad; status: EstadoPedido;
      customer_name: string | null; customer_phone: string | null; total: number;
      dining_tables: { number: number } | null;
      order_items: { id: string; product_name: string; quantity: number; unit_price: number; observation: string | null }[];
    } | null, { merge: false }>();
  if (error) {
    console.error("obtenerDetallePedido", error.code);
    throw new Error("No se pudo cargar el detalle del pedido.");
  }
  if (!data) return null;
  return {
    id: data.id,
    numero: Number(data.daily_number ?? data.order_number),
    fecha: data.business_date ?? null,
    creadoEn: data.created_at,
    modalidad: data.modality,
    estado: data.status,
    mesaNumero: data.dining_tables?.number ?? null,
    nombre: data.customer_name,
    telefono: data.customer_phone,
    totalCentimos: Math.round(Number(data.total) * 100),
    items: data.order_items.map((item) => ({
      id: item.id,
      nombre: item.product_name,
      cantidad: item.quantity,
      precioUnitarioCentimos: Math.round(Number(item.unit_price) * 100),
      observacion: item.observation,
    })),
  };
}

/** US-157: tope de pedidos que trae la lista (el período «30 días» de un restaurante con mucho movimiento). */
export const MAX_PEDIDOS_LISTA = 500;

/**
 * US-157: pedidos del período con sus pagos y su boleta, filtrados SIEMPRE por el restaurante de la
 * sesión (y por RLS: receipts solo la leen caja, dueño y admin).
 * Revisión Sprint 12: pagos y boletas se piden SOLO de los pedidos y cuentas de la lista (por
 * order_id y table_session_id, en lotes de 200 ids y paginados), porque PostgREST corta en 1000 filas
 * y antes había pedidos que se veían «sin pago» o sin boleta.
 */
export async function listarPedidosPeriodo(restauranteId: string, desde: string, hasta: string): Promise<{
  pedidos: PedidoBase[]; pagos: PagoPedido[]; boletas: BoletaPedido[]; recortado: boolean;
}> {
  const supabase = await crearClienteServidor();
  const pedidos = await supabase.from("orders")
      .select("id, order_number, daily_number, business_date, created_at, modality, status, customer_name, customer_phone, total, table_session_id, dining_tables(number), order_items(quantity)")
      .eq("restaurant_id", restauranteId).gte("created_at", desde).lt("created_at", hasta)
      .order("created_at", { ascending: false }).limit(MAX_PEDIDOS_LISTA + 1)
      .overrideTypes<Array<{
        id: string; order_number: number; daily_number?: number | null; business_date?: string | null; created_at: string;
        modality: Modalidad; status: EstadoPedido; customer_name: string | null; customer_phone: string | null; total: number | string;
        table_session_id: string | null; dining_tables: { number: number } | null; order_items: { quantity: number }[];
      }>, { merge: false }>();
  if (pedidos.error) {
    console.error("listarPedidosPeriodo", pedidos.error.code);
    throw new Error("No se pudieron cargar los pedidos.");
  }
  const todas = pedidos.data ?? [];
  const filas = todas.slice(0, MAX_PEDIDOS_LISTA);

  type FilaPago = { id: string; order_id: string | null; table_session_id: string | null; method: PagoPedido["metodo"]; status: PagoPedido["estado"] };
  type FilaBoleta = {
    id: string; order_id: string | null; table_session_id: string | null; series: string; number: number;
    status: BoletaPedido["estado"]; pdf_url: string | null; is_test: boolean;
  };
  const pagosDe = (columna: "order_id" | "table_session_id"): PaginaPorIds<FilaPago> => (lote, inicio, fin) =>
    supabase.from("payments").select("id, order_id, table_session_id, method, status")
      .eq("restaurant_id", restauranteId).in(columna, lote).order("id").range(inicio, fin)
      .overrideTypes<FilaPago[], { merge: false }>();
  const boletasDe = (columna: "order_id" | "table_session_id"): PaginaPorIds<FilaBoleta> => (lote, inicio, fin) =>
    supabase.from("receipts").select("id, order_id, table_session_id, series, number, status, pdf_url, is_test")
      .eq("restaurant_id", restauranteId).in(columna, lote).order("id").range(inicio, fin)
      .overrideTypes<FilaBoleta[], { merge: false }>();
  const pedidoIds = filas.map((f) => f.id);
  const sesionIds = filas.map((f) => f.table_session_id);
  let pagos: FilaPago[];
  let boletas: FilaBoleta[];
  try {
    const [pagosPedido, pagosSesion, boletasPedido, boletasSesion] = await Promise.all([
      leerPorIds(pedidoIds, pagosDe("order_id")), leerPorIds(sesionIds, pagosDe("table_session_id")),
      leerPorIds(pedidoIds, boletasDe("order_id")), leerPorIds(sesionIds, boletasDe("table_session_id")),
    ]);
    pagos = sinRepetidos([...pagosPedido, ...pagosSesion]);
    boletas = sinRepetidos([...boletasPedido, ...boletasSesion]);
  } catch (e) {
    console.error("listarPedidosPeriodo", (e as { codigo?: string }).codigo ?? "ERROR");
    throw new Error("No se pudieron cargar los pedidos.");
  }
  return {
    recortado: todas.length > MAX_PEDIDOS_LISTA,
    pedidos: filas.map((f) => ({
      id: f.id,
      numero: Number(f.daily_number ?? f.order_number),
      fecha: f.business_date ?? null,
      creadoEn: f.created_at,
      modalidad: f.modality,
      estado: f.status,
      mesaNumero: f.dining_tables?.number ?? null,
      nombre: f.customer_name,
      telefono: f.customer_phone,
      totalCentimos: Math.round(Number(f.total) * 100),
      unidades: f.order_items.reduce((suma, item) => suma + item.quantity, 0),
      sesionId: f.table_session_id,
    })),
    pagos: pagos.map((p) => ({ orderId: p.order_id, sesionId: p.table_session_id, metodo: p.method, estado: p.status })),
    boletas: boletas.map((b) => ({
      orderId: b.order_id, sesionId: b.table_session_id, serie: b.series, numero: b.number,
      estado: b.status, pdfUrl: b.pdf_url, prueba: b.is_test,
    })),
  };
}

/** US-157: la boleta del pedido (para llevar: por pedido; en mesa: la de su cuenta). */
export async function obtenerBoletaPedido(restauranteId: string, pedidoId: string): Promise<BoletaPedido | null> {
  const supabase = await crearClienteServidor();
  const pedido = await supabase.from("orders").select("table_session_id").eq("restaurant_id", restauranteId).eq("id", pedidoId).maybeSingle();
  if (pedido.error || !pedido.data) return null;
  const sesion = pedido.data.table_session_id as string | null;
  const consulta = supabase.from("receipts").select("order_id, table_session_id, series, number, status, pdf_url, is_test").eq("restaurant_id", restauranteId);
  const { data, error } = await (sesion ? consulta.eq("table_session_id", sesion) : consulta.eq("order_id", pedidoId)).maybeSingle();
  if (error || !data) return null;
  return {
    orderId: data.order_id, sesionId: data.table_session_id, serie: data.series, numero: data.number,
    estado: data.status as BoletaPedido["estado"], pdfUrl: data.pdf_url, prueba: data.is_test,
  };
}
