import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import { listarMesasConSesion } from "@/features/mesero/sesiones";
import { listarPedidosActivos } from "@/features/mesero/pedidos-activos";
import { sesionReciente, type EstadoMesas } from "./logica";

type PagoEnCaja = { mesa_sesion_id: string; mesa_numero: number; numero: number };

export async function consultarEstadoMesas(restauranteId: string, ahora = Date.now()): Promise<EstadoMesas> {
  const cliente = await crearClienteServidor();
  const [mesas, pedidos, pagos] = await Promise.all([
    listarMesasConSesion(restauranteId),
    listarPedidosActivos(restauranteId, true),
    cliente.rpc("listar_solicitudes_pago_mesero", { p_restaurante: restauranteId }),
  ]);
  if (pagos.error || !Array.isArray(pagos.data)) throw new Error("No se pudieron consultar las solicitudes de pago en caja.");
  const solicitudes = pagos.data as PagoEnCaja[];
  const sesiones = new Map(mesas.filter((m) => m.sesion).map((m) => [m.id, m]));
  return {
    pagosEnCaja: solicitudes.flatMap((p) =>
      mesas.some((mesa) => mesa.numero === p.mesa_numero && mesa.sesion?.id === p.mesa_sesion_id)
        ? [{ mesa: p.mesa_numero, pedido: Number(p.numero) }] : []),
    // Revisión Sprint 12: un pedido PENDING (sin pagar) no está «listo» aunque tenga una línea READY
    // (las bebidas envasadas nacen READY). Solo READY, o IN_PROGRESS con alguna línea READY.
    listos: pedidos.flatMap((p) => p.modalidad === "DINE_IN" && p.mesaId && sesiones.has(p.mesaId)
      && (p.estado === "READY" || (p.estado === "IN_PROGRESS" && p.lineas?.some((linea) => linea.estado === "READY")))
      ? [{ mesa: sesiones.get(p.mesaId)!.numero, pedido: p.numero }] : []),
    habilitadas: mesas.filter((m) => m.sesion && sesionReciente(m.sesion.abiertaDesde, ahora)).map((m) => m.numero),
  };
}
