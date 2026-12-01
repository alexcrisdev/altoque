import "server-only";
import { notFound } from "next/navigation";
import { Insignia } from "@/components/ui";
import { requerirPanel } from "@/features/auth/sesion";
import { obtenerDevolucionPedido } from "@/features/pago-cierre/devoluciones";
import { DevolucionPedido } from "@/features/pago-cierre/devoluciones-vista";
import { AccionesPedido } from "./acciones-pedido";
import { BoletaVista } from "./boleta-vista";
import { ETIQUETA_ESTADO, TONO_ESTADO } from "./estados";
import { obtenerHistorialPedido } from "./historial";
import { IncidenciasPanel } from "./incidencias-panel";
import { listarIncidencias } from "./incidencias-servidor";
import { describirDestino } from "./modalidad";
import { etiquetaNumeroDia } from "./numero-dia";
import { consultarPedidoPagado } from "./pago-pedido";
import { obtenerBoletaPedido, obtenerDetallePedido } from "./pedidos-admin";
import { vistaBoleta } from "./pedidos-lista-logica";

// US-157: detalle de un pedido del admin. Lo usan la página /admin/pedidos/[id] y el panel lateral
// que se abre al tocar una fila de la lista (ruta interceptada). Mismo contenido que antes + boleta.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const soles = (centimos: number) => new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(centimos / 100);

function fechaLima(fecha: string) {
  return new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", dateStyle: "medium", timeStyle: "short" }).format(new Date(fecha));
}

/** Título del pedido (para el encabezado del panel o de la página). */
export async function tituloPedidoAdmin(id: string): Promise<string> {
  if (!UUID.test(id)) notFound();
  const { restauranteId } = await requerirPanel("admin");
  const pedido = await obtenerDetallePedido(restauranteId, id);
  if (!pedido) notFound();
  return `Pedido ${etiquetaNumeroDia(pedido.numero, pedido.fecha)} · ${describirDestino(pedido)}`;
}

export async function DetallePedidoAdmin({ id, Titulo = "h2" }: { id: string; Titulo?: "h1" | "h2" }) {
  if (!UUID.test(id)) notFound();
  // US-106: dueño y admin consultan; como excepción (con motivo) cancelan o modifican en preparación.
  const { restauranteId, roles } = await requerirPanel("admin");
  const pedido = await obtenerDetallePedido(restauranteId, id);
  if (!pedido) notFound();
  const [historial, incidencias, pagado, devolucion, boleta] = await Promise.all([
    obtenerHistorialPedido(pedido.id),
    listarIncidencias(pedido.id),
    // US-105: pago confirmado y devolución, si se canceló pagado.
    pedido.estado === "CANCELLED" ? Promise.resolve(false) : consultarPedidoPagado(pedido.id),
    obtenerDevolucionPedido(restauranteId, pedido.id),
    obtenerBoletaPedido(restauranteId, pedido.id),
  ]);
  const Subtitulo = Titulo === "h1" ? "h2" : "h3";

  return (
    <div className="detalle-pedido grid gap-5" data-tour="detalle-pedido">
      {Titulo === "h1" && <h1 className="text-3xl font-bold">Pedido {etiquetaNumeroDia(pedido.numero, pedido.fecha)}</h1>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Insignia tono={TONO_ESTADO[pedido.estado]}>{ETIQUETA_ESTADO[pedido.estado]}</Insignia>
        {pagado && <Insignia tono="exito">Pagado</Insignia>}
        <span className="text-texto-suave">{fechaLima(pedido.creadoEn)} · {describirDestino(pedido)}</span>
      </div>
      {devolucion && (
        <section aria-label="Devolución" className="rounded-2xl border border-borde bg-superficie p-4">
          <DevolucionPedido devolucion={devolucion} puedeMarcar />
        </section>
      )}
      <AccionesPedido pedidoId={pedido.id} estado={pedido.estado} roles={roles} items={pedido.items} pagado={pagado} />
      <IncidenciasPanel pedidoId={pedido.id} estado={pedido.estado} incidencias={incidencias} soloLectura />

      <section aria-labelledby={`productos-${pedido.id}`}>
        <Subtitulo id={`productos-${pedido.id}`} className="text-lg font-semibold">Productos</Subtitulo>
        <ul className="mt-2 divide-y divide-borde rounded-xl border border-borde bg-superficie">
          {pedido.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-4 px-3 py-2 text-sm">
              <span className="min-w-0"><strong className="tabular-nums">{item.cantidad} ×</strong> {item.nombre}
                {item.observacion && <span className="block text-xs text-aviso-texto">{item.observacion}</span>}
              </span>
              <span className="shrink-0 tabular-nums">{soles(item.precioUnitarioCentimos * item.cantidad)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
          <dt className="font-bold">Total</dt>
          <dd className="text-right text-lg font-bold tabular-nums">{soles(pedido.totalCentimos)}</dd>
          <dt className="text-texto-suave">Boleta</dt>
          <dd className="text-right" data-ayuda="boleta-pedido"><BoletaVista boleta={vistaBoleta(boleta)} /></dd>
        </dl>
      </section>

      <section aria-labelledby={`historial-${pedido.id}`}>
        <Subtitulo id={`historial-${pedido.id}`} className="text-lg font-semibold">Historial de estados</Subtitulo>
        {historial.length === 0 ? (
          <p className="mt-2 text-sm">Este pedido todavía no tiene cambios registrados.</p>
        ) : (
          <ol className="mt-3 space-y-3 border-l-2 border-borde pl-5">
            {historial.map((cambio) => (
              <li key={cambio.id} className="relative rounded-xl border border-borde bg-superficie p-3 text-sm">
                <span className="absolute -left-[1.65rem] top-4 h-3 w-3 rounded-full bg-marca" aria-hidden="true" />
                <p className="font-semibold">
                  {cambio.evento === "MODIFIED" ? "Pedido modificado" : cambio.desde ? `${ETIQUETA_ESTADO[cambio.desde]} → ${ETIQUETA_ESTADO[cambio.hacia]}` : "Inicio del pedido"}
                </p>
                <p className="mt-0.5 text-texto-suave">{cambio.cambiadoPor} · {fechaLima(cambio.creadoEn)}</p>
                {cambio.detalle && <p className="mt-1">{cambio.detalle}</p>}
                {cambio.motivo && <p className="mt-1">Motivo: {cambio.motivo}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
