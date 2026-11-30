"use client";

import { leerAlergia, type FilaAlergia } from "../pedidos/alergias";
import { crearClienteNavegador } from "@/lib/supabase/client";
import type { EstadoPedido } from "../pedidos/estados";
import type { Modalidad } from "../pedidos/modalidad";
import type { PedidoActivo } from "./pedidos-activos";
import type { RealtimeChannel } from "@supabase/supabase-js";

type FilaPedidoRealtime = FilaAlergia & {
  id: string;
  restaurant_id: string;
  order_number: number;
  daily_number?: number | null; // US-105: número del día
  status: EstadoPedido;
  ready_at: string | null;
  modality: Modalidad;
  dining_table_id: string | null;
  customer_name: string | null;
  lines_updated_at?: string | null;
};

export type EstadoCanalPedidos = "SUBSCRIBED" | "CHANNEL_ERROR" | "TIMED_OUT" | "CLOSED";

export function suscribirPedidosRestaurante(
  restauranteId: string,
  obtenerNumeroMesa: (mesaId: string) => number | null,
  alCambiar: (pedido: PedidoActivo) => void,
  alCambiarEstado: (estado: EstadoCanalPedidos) => void,
): () => void {
  const supabase = crearClienteNavegador();
  let activo = true;
  let canal: RealtimeChannel | undefined;

  async function conectar() {
    // Espera el JWT del mesero antes del primer join. Un canal que se abre
    // como anon puede conectar sin que RLS le entregue ningún pedido.
    const { data, error } = await supabase.auth.getSession();
    if (!activo) return;
    if (error || !data.session) {
      alCambiarEstado("CHANNEL_ERROR");
      return;
    }
    await supabase.realtime.setAuth(data.session.access_token);
    if (!activo) return;

    canal = supabase.channel(`mesero-pedidos:${restauranteId}`).on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "orders",
        filter: `restaurant_id=eq.${restauranteId}`,
      }, (cambio) => {
        const fila = cambio.new as FilaPedidoRealtime;
        if (!activo || !fila.id || fila.restaurant_id !== restauranteId) return;
        alCambiar({
          id: fila.id,
          alergia: leerAlergia(fila),
          numero: Number(fila.daily_number ?? fila.order_number),
          creadoEn: "",
          estado: fila.status,
          listoEn: fila.ready_at,
          modalidad: fila.modality,
          mesaId: fila.dining_table_id,
          mesaNumero: fila.dining_table_id ? obtenerNumeroMesa(fila.dining_table_id) : null,
          nombreCliente: fila.customer_name,
          asistido: false,
          ...(fila.lines_updated_at ? { lineasActualizadasEn: fila.lines_updated_at } : {}),
        });
      })
      .subscribe((estado) => {
        if (activo && (estado === "SUBSCRIBED" || estado === "CHANNEL_ERROR" || estado === "TIMED_OUT" || estado === "CLOSED")) {
          alCambiarEstado(estado);
        }
      });
  }

  void conectar().catch(() => { if (activo) alCambiarEstado("CHANNEL_ERROR"); });

  return () => {
    activo = false;
    if (canal) void supabase.removeChannel(canal);
  };
}
