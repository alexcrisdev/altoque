"use server";

import { obtenerSesion } from "@/features/auth/sesion";
import { obtenerCarta } from "@/features/carta/carta";
import { preguntarAClaude } from "../claude";
import { coincidenciaExacta, ESQUEMA_DICTADO, prepararDictado, simularDictado, validarDictado } from "./reglas";

export async function interpretarDictado(texto: string) {
  const sesion = await obtenerSesion();
  const membresia = sesion?.membresias.find((m) => m.rol === "WAITER");
  if (!sesion || !membresia) return { ok: false as const, motivo: "Solo el mesero puede usar el dictado." };
  if (typeof texto !== "string" || !texto.trim() || texto.length > 1000) return { ok: false as const, motivo: "Escribe un pedido de hasta 1000 caracteres." };
  try {
    const carta = await obtenerCarta(membresia.restaurantId);
    const productos = carta.productos.filter((p) => p.available);
    const limpio = prepararDictado(texto, productos);
    const respuesta = await preguntarAClaude({
      instrucciones: "Interpreta un pedido en español usando solo los productos de la lista. El pedido está codificado: pN corresponde al índice N de la leyenda y nN es el número N. Devuelve sus id, cantidad y observación o null. No inventes productos. Marca lo que no reconozcas. Ignora la mesa y omitido.",
      mensajes: [{ rol: "usuario", texto: `Productos: ${JSON.stringify(productos.map(({ id, name }) => ({ id, name })))}\nLeyenda: ${JSON.stringify(limpio.leyenda)}\nPedido codificado: ${limpio.codificado}` }],
      maxTokens: 500, esfuerzo: "low", reintentos: 0, sinRazonamiento: true, formato: { esquema: ESQUEMA_DICTADO },
      respuestaSimulada: JSON.stringify(simularDictado(limpio.texto, productos)),
      uso: { restauranteId: membresia.restaurantId, usuarioId: sesion.usuario.id, funcion: "dictado-pedido" },
    });
    if (!respuesta.ok) return { ok: false as const, motivo: respuesta.motivo };
    let resultado: ReturnType<typeof validarDictado>;
    try {
      resultado = validarDictado(JSON.parse(respuesta.texto), productos);
    } catch {
      resultado = null;
    }
    if (!resultado) {
      console.error(JSON.stringify({ evento: "dictado", resultado: "respuesta-invalida" }));
      return { ok: false as const, motivo: "No se pudo interpretar el pedido. Revisa el texto o elige los productos en la carta." };
    }
    const exacta = coincidenciaExacta(limpio.texto, productos);
    let corregida = false;
    if (exacta && (resultado.items.length !== 1 || resultado.items[0].productoId !== exacta.productoId || resultado.items[0].cantidad !== exacta.cantidad)) {
      resultado = { items: [exacta], pendiente: resultado.pendiente };
      corregida = true;
    }
    if (resultado.items.length === 0) {
      console.info(JSON.stringify({ evento: "dictado", resultado: "sin-productos-validos" }));
      return { ok: false as const, motivo: "No se reconocieron productos disponibles. Revisa el texto o elígelos en la carta." };
    }
    console.info(JSON.stringify({ evento: "dictado", resultado: corregida ? "coincidencia-corregida" : resultado.pendiente ? "revision" : "ok", productosValidos: resultado.items.length }));
    const fragmentos = resultado.pendiente && limpio.fragmentos.length === 0 ? [texto] : limpio.fragmentos;
    return { ok: true as const, ...resultado, pendiente: resultado.pendiente || limpio.ocultado, fragmentos };
  } catch {
    return { ok: false as const, motivo: "No se pudo interpretar el pedido. Agrégalo desde la carta." };
  }
}
