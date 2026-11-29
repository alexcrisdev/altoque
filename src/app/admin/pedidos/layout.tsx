import type { ReactNode } from "react";

// US-157: la lista de pedidos y, encima, el panel lateral del detalle (slot @detalle).
export default function PedidosLayout({ children, detalle }: { children: ReactNode; detalle: ReactNode }) {
  return <>{children}{detalle}</>;
}
