import { Suspense } from "react";
import { DetallePedidoAdmin, tituloPedidoAdmin } from "@/features/pedidos/detalle-pedido-admin";
import { PanelRuta } from "@/features/pedidos/panel-ruta";

// US-157: al tocar un pedido de la lista, su detalle se abre en un panel lateral sin salir de la
// lista (ruta interceptada). Al recargar o entrar por enlace se ve la página completa [id]/page.tsx.
async function Panel({ params }: PageProps<"/admin/pedidos/[id]">) {
  const { id } = await params;
  const titulo = await tituloPedidoAdmin(id);
  return (
    <PanelRuta titulo={titulo} ruta={`/admin/pedidos/${id}`}>
      <DetallePedidoAdmin id={id} />
    </PanelRuta>
  );
}

export default function PanelDetallePedido(props: PageProps<"/admin/pedidos/[id]">) {
  return (
    <Suspense fallback={null}>
      <Panel {...props} />
    </Suspense>
  );
}
