export type EstadoMesas = {
  pagosEnCaja: { mesa: number; pedido: number }[];
  listos: { mesa: number; pedido: number }[];
  habilitadas: number[];
};

export const MINUTOS_RECIENTES = 15;

export function textoEstadoMesas(datos: EstadoMesas): string {
  const pedidos = (lista: EstadoMesas["listos"]) => lista.length
    ? lista.map(({ mesa, pedido }) => `Mesa ${mesa} (pedido N.º ${pedido})`).join(", ")
    : "ninguna";
  return `Solicitudes de pago en caja: ${pedidos(datos.pagosEnCaja)}.\nPedidos listos para llevar a la mesa: ${pedidos(datos.listos)}.\nMesas habilitadas en los últimos ${MINUTOS_RECIENTES} minutos: ${datos.habilitadas.length ? datos.habilitadas.map((mesa) => `Mesa ${mesa}`).join(", ") : "ninguna"}.`;
}

export function sesionReciente(fecha: string, ahora: number): boolean {
  const tiempo = Date.parse(fecha);
  return Number.isFinite(tiempo) && tiempo <= ahora && tiempo >= ahora - MINUTOS_RECIENTES * 60_000;
}
