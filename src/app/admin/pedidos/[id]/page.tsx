import { Suspense } from "react";
import Link from "next/link";
import { DetallePedidoAdmin } from "@/features/pedidos/detalle-pedido-admin";

// Página completa del pedido (enlace directo o al recargar). Desde la lista, el mismo detalle se
// abre en un panel lateral: src/app/admin/pedidos/@detalle/(.)[id] (US-157).
async function Detalle({ params }: PageProps<"/admin/pedidos/[id]">) {
  const { id } = await params;
  return <DetallePedidoAdmin id={id} Titulo="h1" />;
}

export default function DetallePedidoAdminPage(props: PageProps<"/admin/pedidos/[id]">) {
  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <Link href="/admin/pedidos" className="mb-4 inline-flex min-h-11 items-center rounded-lg text-sm text-marca underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca">← Volver a pedidos</Link>
      <Suspense fallback={<p role="status" aria-busy="true">Cargando pedido…</p>}>
        <Detalle {...props} />
      </Suspense>
    </main>
  );
}
