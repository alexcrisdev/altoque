export type EstadoLinea = "PENDING" | "READY" | "DELIVERED";

export const ETIQUETA_LINEA: Record<EstadoLinea, string> = {
  PENDING: "Preparando",
  READY: "Listo",
  DELIVERED: "Entregado",
};

export type LineaPedido = {
  id: string;
  nombre: string;
  cantidad: number;
  estado: EstadoLinea;
  listaEn: string | null;
};

export type FilaLineaPedido = {
  id: string;
  product_name: string;
  quantity: number;
  status: EstadoLinea;
  ready_at: string | null;
};

export function leerLineaPedido(fila: FilaLineaPedido): LineaPedido {
  return { id: fila.id, nombre: fila.product_name, cantidad: fila.quantity, estado: fila.status, listaEn: fila.ready_at };
}

export function estadoDelPedidoPorLineas(estados: readonly EstadoLinea[]): "IN_PROGRESS" | "READY" | "DELIVERED" {
  if (!estados.length || estados.includes("PENDING")) return "IN_PROGRESS";
  return estados.every((estado) => estado === "DELIVERED") ? "DELIVERED" : "READY";
}
