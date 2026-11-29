import { Suspense } from "react";
import { EncabezadoPantalla, MensajeEstado } from "@/components/ui";
import { requerirPanel } from "@/features/auth/sesion";
import { listarPedidosPeriodo } from "@/features/pedidos/pedidos-admin";
import { PedidosLista } from "@/features/pedidos/pedidos-lista";
import { armarFilas, leerPeriodo, rangoPeriodo } from "@/features/pedidos/pedidos-lista-logica";

// US-157: todos los pedidos del período (Hoy por defecto) en una lista compacta.
async function ListaPedidos({ searchParams }: Pick<PageProps<"/admin/pedidos">, "searchParams">) {
  const { restauranteId } = await requerirPanel("admin"); // restaurante de la sesión, nunca del navegador
  const periodo = leerPeriodo((await searchParams).periodo);
  const { desde, hasta } = rangoPeriodo(periodo, new Date());
  const { pedidos, pagos, boletas, recortado } = await listarPedidosPeriodo(restauranteId, desde, hasta);
  return <PedidosLista key={periodo} filas={armarFilas(pedidos, pagos, boletas)} periodo={periodo} recortado={recortado} />;
}

export default function PedidosAdminPage({ searchParams }: PageProps<"/admin/pedidos">) {
  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <div data-tour="pantalla-pedidos">
        <EncabezadoPantalla titulo="Pedidos" subtitulo="Los pedidos del restaurante. Toca uno para ver su detalle, su historial y su boleta." />
      </div>
      <Suspense fallback={<MensajeEstado tipo="cargando" titulo="Cargando pedidos…" />}>
        <ListaPedidos searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
