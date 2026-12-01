import type { Producto } from "../../carta/tipos";
import { agregarAlCarrito, cambiarCantidad, cantidadValida, estaAgotado } from "../../pedidos/carrito-logica";
import type { ItemCarrito } from "../../pedidos/tipos";
import type { LineaDictada } from "./reglas";

export function aplicarLineasDictadas(actuales: ItemCarrito[], lineas: LineaDictada[], productos: Producto[]) {
  if (!lineas.length) return { ok: false as const, motivo: "No se reconocieron productos. Revisa el texto o elígelos en la carta." };
  let nuevos = actuales;
  const porId = new Map(productos.map((p) => [p.id, p]));
  for (const linea of lineas) {
    const producto = porId.get(linea.productoId);
    if (!producto || estaAgotado(producto)) return { ok: false as const, motivo: "Un producto ya no está disponible. Revisa el texto o elígelo en la carta." };
    if (!cantidadValida(linea.cantidad)) return { ok: false as const, motivo: "La cantidad debe estar entre 1 y 20. Revisa el texto." };
    if (nuevos.some((item) => item.productoId === linea.productoId)) return { ok: false as const, motivo: "Un producto ya está en el carrito. Revisa su cantidad antes de continuar." };
    if (typeof producto.quedan === "number" && linea.cantidad > producto.quedan) return { ok: false as const, motivo: `No hay suficientes unidades de ${producto.name}. Quedan ${producto.quedan}. Revisa el texto.` };
    nuevos = cambiarCantidad(agregarAlCarrito(nuevos, producto), producto, linea.cantidad);
    if (!nuevos.some((item) => item.productoId === linea.productoId && item.cantidad === linea.cantidad)) return { ok: false as const, motivo: "No se pudo agregar el producto al carrito. Revisa el texto y el carrito." };
    nuevos = nuevos.map((item) => item.productoId === linea.productoId ? { ...item, observacion: linea.observacion } : item);
  }
  return { ok: true as const, items: nuevos };
}
