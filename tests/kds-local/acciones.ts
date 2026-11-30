import type { PedidoCocina } from "../../src/features/cocina/tipos";
import { pedidosSugeridos, prepararConsultaVoz, simularComando } from "../../src/features/cocina/comandos-voz";
import { filtrarLineasDeCocina } from "../../src/features/cocina/kds-logica";
import { estadoDelPedidoPorLineas } from "../../src/features/pedidos/lineas-pedido";

type PedidoSimulado = Omit<PedidoCocina, "items"> & {
  items: (PedidoCocina["items"][number] & { requires_preparation?: boolean })[];
};

export function crearPedido(numero: number): PedidoCocina {
  return {
    id: `00000000-0000-4000-8000-${String(numero).padStart(12, "0")}`, numero,
    creadoEn: new Date(Date.now() - (11 - numero) * 60000).toISOString(), estado: "IN_PROGRESS",
    modalidad: "DINE_IN", mesaNumero: 3, nombreCliente: null, asistido: false,
    items: [{ nombre: "Ceviche clásico", cantidad: 2, observacion: "Sin ají", alergenos: ["Pescado"] }], incidenciasAbiertas: [],
  };
}
declare global {
  interface Window {
    kds: { pedidos: PedidoSimulado[]; pedidosEsperandoPago: number; llamadas: { id: string; deshacer: boolean }[]; consultas: number; fallar: boolean; tonos: number };
  }
}
window.kds = { pedidos: Array.from({ length: 10 }, (_, i) => crearPedido(10 - i)), pedidosEsperandoPago: 2, llamadas: [], consultas: 0, fallar: false, tonos: 0 };
export async function obtenerKds() {
  window.kds.consultas++;
  if (window.kds.fallar) return { ok: false as const, restauranteId: "demo-local" };
  const pedidos = structuredClone(window.kds.pedidos).flatMap((pedido) => {
    const items = filtrarLineasDeCocina(pedido.items);
    return items.length ? [{ ...pedido, items }] : [];
  });
  return { ok: true as const, restauranteId: "demo-local", actualizadoEn: Date.now(), pedidos, pedidosEsperandoPago: window.kds.pedidosEsperandoPago };
}
export async function cambiarEstadoKds(id: string, deshacer = false) {
  window.kds.llamadas.push({ id, deshacer });
  const pedido = window.kds.pedidos.find((p) => p.id === id)!;
  pedido.estado = deshacer ? "IN_PROGRESS" : "READY";
  pedido.listoEn = deshacer ? null : new Date().toISOString();
  return { ok: true as const };
}

export async function cambiarEstadoLineaKds(pedidoId: string, lineaId: string, deshacer: boolean) {
  const pedido = window.kds.pedidos.find((p) => p.id === pedidoId)!;
  const linea = pedido.items.find((item) => item.id === lineaId)!;
  linea.estado = deshacer ? "PENDING" : "READY";
  linea.listaEn = deshacer ? null : new Date().toISOString();
  pedido.estado = estadoDelPedidoPorLineas(pedido.items.map((item) => item.estado ?? "PENDING"));
  return { ok: true as const };
}

export async function sugerirPedidoPorVoz(frase: string) {
  const pedidos = window.kds.pedidos;
  const numeros = simularComando(prepararConsultaVoz(frase, pedidos));
  return { ids: pedidosSugeridos({ numeros }, pedidos), mensaje: undefined };
}
