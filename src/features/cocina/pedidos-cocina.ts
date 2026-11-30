import "server-only";
import { leerAlergia, type FilaAlergia } from "../pedidos/alergias";
import { crearClienteServidor } from "../../lib/supabase/server";
import type { EstadoPedido } from "../pedidos/estados";
import type { Modalidad } from "@/features/pedidos/modalidad";
import type { PedidoCocina } from "./tipos";
import type { TipoIncidencia } from "../pedidos/incidencias";
import { diaLima, filtrarLineasDeCocina } from "./kds-logica";
import type { EstadoLinea } from "../pedidos/lineas-pedido";

type FilaPedido = FilaAlergia & {
  id: string;
  order_number: number;
  daily_number?: number | null; // US-105: número del día
  created_at: string;
  status: EstadoPedido;
  ready_at?: string | null;
  modality: Modalidad;
  source: "QR" | "WAITER";
  customer_name: string | null;
  dining_tables: { number: number } | null;
  order_items: { id?: string; status?: EstadoLinea; ready_at?: string | null; product_id?: string; product_name: string; quantity: number; observation: string | null; requires_preparation?: boolean; products?: { allergens: string[] } | null }[];
  order_incidents: { id: string; type: TipoIncidencia; description: string; status: "OPEN" | "RESOLVED"; created_at: string }[];
};

export async function listarPedidosCocina(restauranteId: string, diaKds?: number): Promise<PedidoCocina[]> {
  const supabase = await crearClienteServidor();
  function consultar(conPreparacion: boolean, conEstados = false) {
    const lineas = diaKds === undefined ? "product_name, quantity, observation" : "product_id, product_name, quantity, observation, products(allergens)";
    const consultaBase = supabase
      .from("orders")
      .select(`id, order_number, daily_number, created_at, status, ready_at, modality, source, customer_name, allergy_answer, allergens, allergy_note, dining_tables(number), order_items(${lineas}${conPreparacion ? ", requires_preparation" : ""}${conEstados ? ", id, status, ready_at" : ""}), order_incidents(id, type, description, status, created_at)`)
      .eq("restaurant_id", restauranteId)
      .in("status", diaKds === undefined ? ["IN_PROGRESS", "READY"] : ["IN_PROGRESS", "READY", "CANCELLED"]);
    const dia = diaKds === undefined ? null : diaLima(diaKds);
    const consulta = dia ? consultaBase.gte("created_at", dia.inicio).lt("created_at", dia.fin) : consultaBase;
    return consulta.order("created_at", { ascending: true })
      .order("order_number", { ascending: true })
      .overrideTypes<FilaPedido[], { merge: false }>();
  }
  const esKds = diaKds !== undefined;
  let { data, error } = await consultar(esKds, esKds);
  if (esKds && error?.code === "42703") ({ data, error } = await consultar(true));
  if (error?.code === "42703" && error.message?.includes("requires_preparation")) {
    ({ data, error } = await consultar(false));
  }

  if (error) {
    console.error(error.code);
    throw new Error("No se pudieron cargar los pedidos de cocina.");
  }

  return (data ?? []).flatMap((fila) => {
    const lineas = filtrarLineasDeCocina(fila.order_items);
    if (fila.order_items.length > 0 && lineas.length === 0) return [];
    return [{
    id: fila.id,
    alergia: leerAlergia(fila),
    numero: Number(fila.daily_number ?? fila.order_number),
    creadoEn: fila.created_at,
    estado: fila.status,
    ...(fila.status === "READY" ? { listoEn: fila.ready_at ?? null } : {}),
    modalidad: fila.modality,
    asistido: fila.source === "WAITER",
    mesaNumero: fila.dining_tables?.number ?? null,
    nombreCliente: fila.customer_name,
    ...(fila.modality === "DINE_IN" && fila.order_items.length >= 2 && lineas.every((i) => i.id && i.status)
      ? { porLineas: true } : {}),
    items: lineas.map((item) => ({
      nombre: item.product_name,
      cantidad: item.quantity,
      observacion: item.observation,
      ...(item.id && item.status ? { id: item.id, estado: item.status, listaEn: item.ready_at } : {}),
      ...(diaKds === undefined ? {} : {
        alergenos: item.products?.allergens ?? [],
        ...(item.product_id ? { productoId: item.product_id } : {}),
      }),
    })),
    incidenciasAbiertas: fila.order_incidents.filter((incidencia) => incidencia.status === "OPEN").map((incidencia) => ({
      id: incidencia.id,
      tipo: incidencia.type,
      descripcion: incidencia.description,
      creadaEn: incidencia.created_at,
    })),
    }];
  });
}

// Solo devuelve el total: no consulta ni expone los platos de pedidos pendientes.
export async function contarPedidosEsperandoPago(restauranteId: string): Promise<number> {
  const supabase = await crearClienteServidor();
  const { count, error } = await supabase.from("orders")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restauranteId)
    .eq("status", "PENDING");

  if (error) {
    console.error("contarPedidosEsperandoPago", error.code);
    throw new Error("No se pudieron contar los pedidos que esperan pago.");
  }
  return count ?? 0;
}

// Solo se consulta tras un rechazo para distinguir una cancelación de otro cambio.
export async function obtenerEstadoActualCocina(restauranteId: string, pedidoId: string): Promise<EstadoPedido | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("orders")
    .select("status")
    .eq("restaurant_id", restauranteId)
    .eq("id", pedidoId)
    .maybeSingle()
    .overrideTypes<{ status: EstadoPedido } | null, { merge: false }>();
  if (error) {
    console.error(error.code);
    throw new Error("No se pudo consultar el estado actual del pedido.");
  }
  return data?.status ?? null;
}
