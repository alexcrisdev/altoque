import { textoAlergia } from "../pedidos/alergias";
import type { PedidoCocina } from "./tipos";

const lista = new Intl.ListFormat("es-PE", { style: "long", type: "conjunction" });
export const PREFERENCIA_LECTURA_KDS = "altoque:cocina:lectura-pedidos";

export function destinoCocina(pedido: Pick<PedidoCocina, "modalidad" | "mesaNumero">): string {
  if (pedido.modalidad === "TAKEAWAY") return "Para llevar";
  return pedido.mesaNumero === null ? "En mesa" : `Mesa ${pedido.mesaNumero}`;
}

export function textoParaLeerPedido(pedido: PedidoCocina): string {
  const platos = lista.format(pedido.items.map((item) => item.cantidad === 1
    ? `1 ${item.nombre}`
    : `${item.cantidad} porciones de ${item.nombre}`));
  const alergia = textoAlergia(pedido.alergia);
  const destino = destinoCocina(pedido);
  return `Nuevo: ${destino}${platos ? `, ${platos}` : ""}.${alergia ? ` Atención, alergia a ${alergia.slice("Alergia: ".length)}.` : ""}`;
}

export function sugerenciasAgruparPedidos(pedidos: readonly PedidoCocina[]) {
  const grupos = new Map<string, { clave: string; nombre: string; cantidad: number }>();
  for (const pedido of pedidos) {
    if (pedido.estado !== "IN_PROGRESS" || pedido.alergia?.respuesta === "YES") continue;
    for (const item of pedido.items) {
      // Una observación puede cambiar la preparación. La tarjeta sigue mostrando
      // estos platos, pero la sugerencia no los mezcla con las porciones normales.
      if (item.observacion?.trim()) continue;
      const clave = item.productoId ?? item.nombre;
      const anterior = grupos.get(clave);
      if (anterior) anterior.cantidad += item.cantidad;
      else grupos.set(clave, { clave, nombre: item.nombre, cantidad: item.cantidad });
    }
  }
  return [...grupos.values()].filter((grupo) => grupo.cantidad > 1)
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, "es-PE"));
}

export function vozDisponible(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

export function leerPedido(pedido: PedidoCocina) {
  const anuncio = new window.SpeechSynthesisUtterance(textoParaLeerPedido(pedido));
  anuncio.lang = "es-PE";
  const voz = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase() === "es-pe");
  if (voz) anuncio.voice = voz;
  window.speechSynthesis.speak(anuncio);
}
