import type { AlergiaPedido } from "../pedidos/alergias";
import "server-only";
import { leerAlergia, type FilaAlergia } from "../pedidos/alergias";
import { crearClienteServidor } from "../../lib/supabase/server";
import { ESTADOS_ACTIVOS, type EstadoPedido } from "../pedidos/estados";
import type { Modalidad } from "../pedidos/modalidad";
import { leerLineaPedido, type FilaLineaPedido, type LineaPedido } from "../pedidos/lineas-pedido";

export type PedidoActivo = {
  alergia?: AlergiaPedido | null;
  id: string;
  numero: number;
  creadoEn: string;
  estado: EstadoPedido;
  listoEn: string | null;
  modalidad: Modalidad;
  mesaId: string | null;
  mesaNumero: number | null;
  nombreCliente: string | null;
  asistido: boolean;
  lineas?: LineaPedido[];
  lineasActualizadasEn?: string;
};

type FilaPedido = FilaAlergia & {
  id: string;
  order_number: number;
  daily_number?: number | null; // US-105: número del día
  created_at: string;
  status: EstadoPedido;
  ready_at: string | null;
  modality: Modalidad;
  dining_table_id: string | null;
  dining_tables: { number: number } | null;
  customer_name: string | null;
  source: "QR" | "WAITER";
  order_items?: FilaLineaPedido[];
};

const CAMPOS = "id, order_number, daily_number, created_at, status, ready_at, modality, dining_table_id, dining_tables(number), customer_name, allergy_answer, allergens, allergy_note, source";

export async function listarPedidosActivos(restauranteId: string, incluirLineas = false): Promise<PedidoActivo[]> {
  const supabase = await crearClienteServidor();
  const consultar = (campos: string) => supabase.from("orders")
    .select(campos)
    .eq("restaurant_id", restauranteId)
    .in("status", ESTADOS_ACTIVOS)
    .order("created_at", { ascending: true })
    .overrideTypes<FilaPedido[], { merge: false }>();
  const ampliado = await consultar(incluirLineas ? `${CAMPOS}, order_items(id, product_name, quantity, status, ready_at)` : CAMPOS);
  const { data, error } = ampliado.error?.code === "42703" ? await consultar(CAMPOS) : ampliado;

  if (error) {
    console.error("listarPedidosActivos", error.code);
    throw new Error("No se pudieron cargar los pedidos activos.");
  }

  return (data ?? []).map((fila) => ({
    id: fila.id,
    alergia: leerAlergia(fila),
    numero: Number(fila.daily_number ?? fila.order_number),
    creadoEn: fila.created_at,
    estado: fila.status,
    listoEn: fila.ready_at,
    modalidad: fila.modality,
    mesaId: fila.dining_table_id,
    mesaNumero: fila.dining_tables?.number ?? null,
    nombreCliente: fila.customer_name,
    asistido: fila.source === "WAITER",
    ...(fila.modality === "DINE_IN" && fila.order_items && fila.order_items.length >= 2
      ? { lineas: fila.order_items.map(leerLineaPedido) } : {}),
  }));
}
