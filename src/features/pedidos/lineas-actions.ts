"use server";

import { revalidatePath } from "next/cache";
import { obtenerSesion } from "../auth/sesion";
import { membresiaDelPanel } from "../auth/membresias";
import { ETIQUETA_LINEA, type EstadoLinea } from "./lineas-pedido";
import { guardarEstadoLinea } from "./lineas-servidor";
import { mensajeErrorEstado } from "./estados";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function cambiarEstadoLinea(pedidoId: string, lineaId: string, estado: EstadoLinea) {
  if (typeof pedidoId !== "string" || typeof lineaId !== "string" || typeof estado !== "string"
    || !UUID.test(pedidoId) || !UUID.test(lineaId) || !Object.hasOwn(ETIQUETA_LINEA, estado)) {
    return { ok: false as const, mensaje: "Los datos del plato no son válidos." };
  }
  const rol = estado === "DELIVERED" ? "WAITER" : "KITCHEN";
  const sesion = await obtenerSesion();
  const membresia = membresiaDelPanel(sesion, [rol]);
  if (!membresia) return { ok: false as const, mensaje: mensajeErrorEstado("FORBIDDEN") };
  const { error } = await guardarEstadoLinea(membresia.restaurantId, pedidoId, lineaId, estado);
  if (error) {
    const codigo = ["FORBIDDEN", "UNDO_EXPIRED", "INVALID_TRANSITION", "ACCOUNT_CLOSED"].find((c) => error.message.includes(c));
    return { ok: false as const, mensaje: codigo ? mensajeErrorEstado(codigo) : "No pudimos actualizar el plato." };
  }
  revalidatePath("/cocina");
  revalidatePath("/mesero");
  revalidatePath("/mesero/pedidos/" + pedidoId);
  return { ok: true as const };
}
