"use client";

// US-157: pedidos en una lista compacta: período (en la URL), chips de estado y buscar por mesa.
// Al tocar una fila se abre su detalle en un panel lateral (ruta interceptada /admin/pedidos/[id]).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Insignia, MensajeEstado } from "@/components/ui";
import { formatearPrecio } from "../carta/formato";
import { BoletaVista } from "./boleta-vista";
import { ETIQUETA_ESTADO, TONO_ESTADO } from "./estados";
import { describirDestino } from "./modalidad";
import { etiquetaNumeroDia } from "./numero-dia";
import {
  contarPorGrupo, filtrarPedidos, GRUPOS, PERIODOS, type FilaPedido, type GrupoEstado, type PeriodoPedidos,
} from "./pedidos-lista-logica";

const hora = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit" });
const soles = (centimos: number) => formatearPrecio(centimos / 100);

export function PedidosLista({ filas, periodo, recortado }: { filas: FilaPedido[]; periodo: PeriodoPedidos; recortado: boolean }) {
  const router = useRouter();
  const [cargando, iniciar] = useTransition();
  const [grupo, setGrupo] = useState<GrupoEstado>("Todos");
  const [busqueda, setBusqueda] = useState("");
  const visibles = filtrarPedidos(filas, { grupo, busqueda });
  const cuenta = contarPorGrupo(filas, busqueda);
  const variosDias = periodo !== "hoy";

  return (
    <section aria-label="Pedidos del restaurante" aria-busy={cargando}>
      <search aria-label="Filtrar pedidos" className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:flex lg:items-end">
          <label className="grid gap-1 text-sm font-semibold lg:w-56">Período
            <select value={periodo} onChange={(e) => {
              const valor = e.target.value;
              iniciar(() => router.replace(valor === "hoy" ? "/admin/pedidos" : `/admin/pedidos?periodo=${valor}`, { scroll: false }));
            }}>
              {PERIODOS.map((p) => <option key={p.valor} value={p.valor}>{p.texto}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold lg:w-64">Buscar por mesa
            <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Ej. 4 o «para llevar»"
              spellCheck={false} data-tour="buscar-mesa" />
          </label>
        </div>
        <div role="group" aria-label="Estado del pedido" className="flex flex-wrap gap-2" data-ayuda="chips-estado">
          {GRUPOS.map((g) => (
            <button key={g} type="button" className="chip" aria-pressed={grupo === g} onClick={() => setGrupo(g)}>
              {g} <span className="chip-cuenta">{cuenta[g]}</span>
            </button>
          ))}
        </div>
      </search>

      <p role="status" className="mt-4 text-sm text-texto-suave">
        <strong className="text-texto">{visibles.length}</strong> {visibles.length === 1 ? "pedido" : "pedidos"} · más recientes primero
        {recortado && " · se muestran los 500 más recientes del período"}
      </p>

      {visibles.length === 0 ? (
        <div className="mt-3"><MensajeEstado tipo="vacio" titulo="No hay pedidos con estos filtros" descripcion="Cambia el período, el estado o la mesa." /></div>
      ) : (
        <div className="tabla-compacta tabla-pedidos mt-3">
          <table>
            <caption className="sr-only">Pedidos filtrados. Toca el número para ver el detalle.</caption>
            <thead>
              <tr>
                <th scope="col">N.º</th>
                <th scope="col">Hora</th>
                <th scope="col">Mesa u origen</th>
                <th scope="col" className="text-right">Productos</th>
                <th scope="col" className="text-right">Total</th>
                <th scope="col">Pago</th>
                <th scope="col">Estado</th>
                <th scope="col" className="solo-escritorio" data-ayuda="boleta-pedido">Boleta</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((p) => {
                const destino = describirDestino(p);
                return (
                  // El enlace del número es lo accesible; tocar el resto de la fila es un atajo para el mouse/dedo.
                  <tr key={p.id} onClick={(e) => {
                    // Los enlaces de la fila (número, boleta) hacen lo suyo; el resto de la fila abre el detalle.
                    if ((e.target as Element).closest("a, button")) return;
                    router.push(`/admin/pedidos/${p.id}`, { scroll: false });
                  }}>
                    <td data-area="numero">
                      <Link href={`/admin/pedidos/${p.id}`} scroll={false} className="boton-numero"
                        aria-label={`Ver pedido ${etiquetaNumeroDia(p.numero, variosDias ? p.fecha : null)} de ${destino}`}>
                        {etiquetaNumeroDia(p.numero, variosDias ? p.fecha : null)}
                      </Link>
                    </td>
                    <td data-area="hora" className="whitespace-nowrap tabular-nums text-texto-suave"><time dateTime={p.creadoEn}>{hora.format(new Date(p.creadoEn))}</time></td>
                    <td data-area="origen" className="font-semibold">{destino}</td>
                    <td data-area="productos" className="text-right tabular-nums">{p.unidades}<span className="etiqueta-movil"> prod.</span></td>
                    <td data-area="total" className="text-right font-semibold tabular-nums">{soles(p.totalCentimos)}</td>
                    <td data-area="pago" className={p.pago === "Por cobrar" || p.pago === "—" ? "text-texto-suave" : ""}>{p.pago}</td>
                    <td data-area="estado"><Insignia tono={TONO_ESTADO[p.estado]} className="whitespace-nowrap px-2">{ETIQUETA_ESTADO[p.estado]}</Insignia></td>
                    <td data-area="boleta" className="solo-escritorio"><BoletaVista boleta={p.boleta} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
