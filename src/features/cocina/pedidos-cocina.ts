import "server-only";
import { leerAlergia, type FilaAlergia } from "../pedidos/alergias";
import { crearClienteServidor } from "../../lib/supabase/server";
import type { EstadoPedido } from "../pedidos/estados";
import type { Modalidad } from "@/features/pedidos/modalidad";
import type { PedidoCocina } from "./tipos";
import type { TipoIncidencia } from "../pedidos/incidencias";
import { diaLima } from "./kds-logica";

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
  order_items: { product_id?: string; product_name: string; quantity: number; observation: string | null; products?: { allergens: string[] } | null }[];
  order_incidents: { id: string; type: TipoIncidencia; description: string; status: "OPEN" | "RESOLVED"; created_at: string }[];
};

export async function listarPedidosCocina(restauranteId: string, diaKds?: number): Promise<PedidoCocina[]> {
  const supabase = await crearClienteServidor();
  let consulta = supabase
    .from("orders")
    .select(diaKds === undefined
      ? "id, order_number, daily_number, created_at, status, ready_at, modality, source, customer_name, allergy_answer, allergens, allergy_note, dining_tables(number), order_items(product_name, quantity, observation), order_incidents(id, type, description, status, created_at)"
      : "id, order_number, daily_number, created_at, status, ready_at, modality, source, customer_name, allergy_answer, allergens, allergy_note, dining_tables(number), order_items(product_id, product_name, quantity, observation, products(allergens)), order_incidents(id, type, description, status, created_at)")
    .eq("restaurant_id", restauranteId)
    // US-085: un pedido que espera pago no entra en ninguna vista de cocina.
    .in("status", diaKds === undefined ? ["IN_PROGRESS", "READY"] : ["IN_PROGRESS", "READY", "CANCELLED"]);
  if (diaKds !== undefined) {
    const { inicio, fin } = diaLima(diaKds);
    consulta = consulta.gte("created_at", inicio).lt("created_at", fin);
  }
  const { data, error } = await consulta
    .order("created_at", { ascending: true })
    .order("order_number", { ascending: true })
    .overrideTypes<FilaPedido[], { merge: false }>();

  if (error) {
    console.error(error.code);
    throw new Error("No se pudieron cargar los pedidos de cocina.");
  }

  return (data ?? []).map((fila) => ({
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
    items: fila.order_items.map((item) => ({
      nombre: item.product_name,
      cantidad: item.quantity,
      observacion: item.observation,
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
  }));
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
