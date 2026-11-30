"use server";

import { revalidatePath, updateTag } from "next/cache";
import { etiquetaDashboard } from "../dashboard/periodo-logica";
import { guardarEstadoPedido } from "./estado-servidor";
import { obtenerSesion } from "../auth/sesion";
import { registrarAccesoDenegado } from "../auth/registro-accesos";
import type { Rol } from "../auth/permisos";
import { mensajeErrorEstado, type EstadoPedido } from "./estados";

const estados: EstadoPedido[] = ["PENDING", "ACCEPTED", "IN_PROGRESS", "READY", "DELIVERED", "CANCELLED"];
const codigos = ["ORDER_NOT_FOUND", "INVALID_TRANSITION", "FORBIDDEN", "REASON_REQUIRED", "INVALID_REASON", "UNDO_EXPIRED", "ACCOUNT_CLOSED"];

export async function cambiarEstadoPedido(
  pedidoId: string,
  nuevoEstado: EstadoPedido,
  motivo?: string,
): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  const sesion = await obtenerSesion();
  if (!sesion || !sesion.membresias.length) return { ok: false, mensaje: mensajeErrorEstado("FORBIDDEN") };
  if (!/^[0-9a-f-]{36}$/i.test(pedidoId) || !estados.includes(nuevoEstado)) {
    return { ok: false, mensaje: "Los datos del pedido no son válidos." };
  }
  // US-106: la misma matriz que estados.ts y cambiar_estado_pedido.
  const rolesNecesarios: Record<EstadoPedido, Rol[]> = {
    PENDING: [],
    ACCEPTED: [],
    IN_PROGRESS: ["KITCHEN"],
    READY: ["KITCHEN"],
    DELIVERED: ["WAITER"],
    CANCELLED: ["WAITER", "OWNER", "ADMIN"],
  };
  const rolesUsuario = sesion.membresias.map((m) => m.rol);
  if (!rolesNecesarios[nuevoEstado].some((rol) => rolesUsuario.includes(rol))) {
    await registrarAccesoDenegado(rolesUsuario);
    return { ok: false, mensaje: mensajeErrorEstado("FORBIDDEN") };
  }

  const { error } = await guardarEstadoPedido(pedidoId, nuevoEstado, motivo);
  if (error) {
    const codigo = codigos.find((c) => error.message.includes(c));
    return { ok: false, mensaje: mensajeErrorEstado(codigo ?? "") };
  }

  // US-155: un pedido cancelado (también de días pasados) cambia las cifras: se borran los
  // números guardados del Dashboard de su restaurante.
  if (nuevoEstado === "CANCELLED") {
    for (const id of new Set(sesion.membresias.map((m) => m.restaurantId))) updateTag(etiquetaDashboard(id));
  }
  revalidatePath("/cocina");
  revalidatePath("/mesero");
  revalidatePath("/admin/pedidos");
  revalidatePath(`/admin/pedidos/${pedidoId}`);
  revalidatePath(`/mesero/pedidos/${pedidoId}`);
  return { ok: true };
}
