import "server-only";

import { crearClienteServidor } from "../../lib/supabase/server";
import { leerLineaPedido, type EstadoLinea, type FilaLineaPedido } from "./lineas-pedido";

export async function leerLineasMesero(restauranteId: string, pedidoId: string) {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("orders")
    .select("order_items(id, product_name, quantity, status, ready_at)")
    .eq("restaurant_id", restauranteId).eq("id", pedidoId)
    .maybeSingle().overrideTypes<{ order_items: FilaLineaPedido[] } | null, { merge: false }>();
  if (error) {
    if (error.code === "42703") return [];
    throw new Error("No se pudieron cargar los productos del pedido.");
  }
  return data?.order_items.map(leerLineaPedido) ?? [];
}

export async function guardarEstadoLinea(restauranteId: string, pedidoId: string, lineaId: string, estado: EstadoLinea) {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("orders")
    .select("id, order_items!inner(id)").eq("id", pedidoId).eq("restaurant_id", restauranteId)
    .eq("order_items.id", lineaId).maybeSingle();
  if (error) return { error };
  if (!data) return { error: { message: "ORDER_ITEM_NOT_FOUND" } };
  return supabase.rpc("cambiar_estado_linea_cocina", { p_linea_id: lineaId, p_estado: estado });
}
