// US-155: bloques del Dashboard único (componentes de servidor, sin manejadores de eventos).
import type { ReactNode } from "react";
import { Insignia, Tarjeta } from "@/components/ui";
import { formatearPrecio } from "@/features/carta/formato";
import { ETIQUETA_METODO } from "@/features/pago-cierre/cuenta-logica";
import type { DatosDashboard } from "../dashboard";
import {
  contarMesas, indicePico, METODOS_DASHBOARD, porcentajes, textoVariacion, variacion,
  type Alerta, type Ranking, type Serie, type Valor,
} from "../dashboard-logica";

const soles = (centimos: number) => formatearPrecio(centimos / 100);

function Indicador({ titulo, valor, formato, anterior, menosEsMejor = false, "data-ayuda": ayuda, explicaVariacion = false }: {
  titulo: string; valor: Valor; formato: (n: number) => string; anterior: string; menosEsMejor?: boolean; "data-ayuda": string; explicaVariacion?: boolean;
}) {
  const v = variacion(valor, menosEsMejor);
  const color = v.estado === "sube" || v.estado === "baja" ? (v.bueno ? "text-exito-texto" : "text-peligro-texto") : "text-texto-suave";
  const lector = v.estado === "sube" ? `Sube ${v.pct} % frente a ${anterior}.` : v.estado === "baja" ? `Baja ${v.pct} % frente a ${anterior}.` : textoVariacion(v, anterior);
  return (
    <Tarjeta relleno="compacto" className="indicador-vivo min-w-0 space-y-1" data-ayuda={ayuda}>
      <h3 className="text-sm font-normal text-texto-suave">{titulo}</h3>
      <p className="text-2xl font-bold tabular-nums">{valor.actual === null ? "—" : formato(valor.actual)}</p>
      <p className={`text-xs font-semibold tabular-nums ${color}`} data-ayuda={explicaVariacion ? "variacion" : undefined}>
        <span aria-hidden="true">{textoVariacion(v, anterior)}</span>
        <span className="sr-only">{lector}</span>
      </p>
    </Tarjeta>
  );
}

// US-155 (personalizable): columnas según cuántas cifras se ven, para que no queden huecos.
const COLUMNAS_CIFRAS: Record<number, string> = {
  1: "sm:grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-4", 5: "sm:grid-cols-3 xl:grid-cols-5",
};
const CIFRAS = ["ventas", "pedidos", "ticket", "satisfaccion", "tiempo-cocina"] as const;

export function Indicadores({ datos, anterior, visibles = CIFRAS }: { datos: DatosDashboard; anterior: string; visibles?: readonly string[] }) {
  const cifra: Record<(typeof CIFRAS)[number], ReactNode> = {
    ventas: <Indicador key="ventas" titulo="Ventas" valor={datos.ventas} formato={soles} anterior={anterior} data-ayuda="ventas" explicaVariacion />,
    pedidos: <Indicador key="pedidos" titulo="Pedidos" valor={datos.pedidos} formato={(n) => String(n)} anterior={anterior} data-ayuda="pedidos-indicador" />,
    ticket: <Indicador key="ticket" titulo="Ticket promedio" valor={datos.ticket} formato={soles} anterior={anterior} data-ayuda="ticket" />,
    satisfaccion: <Indicador key="satisfaccion" titulo="Satisfacción" valor={datos.satisfaccion} formato={(n) => `${n.toFixed(1)} ★`} anterior={anterior} data-ayuda="satisfaccion" />,
    "tiempo-cocina": <Indicador key="tiempo-cocina" titulo="Tiempo de cocina" valor={datos.cocinaMin} formato={(n) => (n < 1 ? "< 1 min" : `${n} min`)} anterior={anterior} menosEsMejor data-ayuda="tiempo-cocina" />,
  };
  const ids = visibles.filter((id): id is (typeof CIFRAS)[number] => (CIFRAS as readonly string[]).includes(id));
  if (ids.length === 0) return null;
  return (
    <section aria-label="Indicadores del período" className={`indicadores-dashboard grid grid-cols-2 gap-3 ${COLUMNAS_CIFRAS[ids.length]}`} data-tour="indicadores">
      {ids.map((id) => cifra[id])}
    </section>
  );
}

export function GraficoVentas({ serie }: { serie: Serie }) {
  const { puntos, tipo } = serie;
  const maximo = Math.max(...puntos.map((p) => p.valor), 1);
  const pico = indicePico(puntos);
  const paso = puntos.length > 16 ? 5 : puntos.length > 10 ? 2 : 1;
  const ancho = puntos.length * 10;
  const nombrePico = tipo === "hora" ? "Hora pico" : "Día pico";
  return (
    <figure className="grafico-ventas">
      <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {pico === null ? (
          <span className="text-texto-suave">Aún no hay ventas en este período.</span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <span aria-hidden="true" className="inline-block size-3 rounded-sm bg-marino" />
              {nombrePico}: {puntos[pico].detalle} · <span className="tabular-nums">{soles(puntos[pico].valor)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-texto-suave">
              <span aria-hidden="true" className="inline-block size-3 rounded-sm bg-azul-cielo" />Resto
            </span>
          </>
        )}
      </p>
      <svg viewBox={`0 0 ${ancho} 100`} preserveAspectRatio="none" aria-hidden="true" className="h-36 w-full">
        <line x1="0" x2={ancho} y1="99.5" y2="99.5" className="stroke-borde" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {puntos.map((p, i) => {
          const alto = Math.max((p.valor / maximo) * 96, p.valor > 0 ? 2 : 0);
          return (
            <rect key={i} x={i * 10 + 1.5} y={100 - alto} width={7} height={alto} className={i === pico ? "fill-marino" : "fill-azul-cielo"}>
              <title>{`${p.detalle} · ${soles(p.valor)}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="grafico-ejes" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${puntos.length}, minmax(0, 1fr))` }}>
        {puntos.map((p, i) => <span key={i} className={i === pico ? "font-bold text-texto" : ""}>{i % paso === 0 || i === pico ? p.etiqueta : ""}</span>)}
      </div>
      <figcaption className="sr-only">
        {`Ventas por ${tipo === "hora" ? "hora" : "día"}. `}
        {pico !== null ? `${nombrePico}: ${puntos[pico].detalle}, ${soles(puntos[pico].valor)}. ` : "Sin ventas. "}
        {puntos.filter((p) => p.valor > 0).map((p) => `${p.detalle}: ${soles(p.valor)}`).join("; ")}
      </figcaption>
    </figure>
  );
}

export function ListaRanking({ titulo, ranking, vacio, tono = "marca", "data-ayuda": ayuda, className = "" }: {
  titulo: string; ranking: Ranking; vacio: string; tono?: "marca" | "suave"; "data-ayuda": string; className?: string;
}) {
  const maximo = Math.max(...ranking.map((p) => p.unidades), 1);
  return (
    <Tarjeta className={`min-w-0 space-y-3 ${className}`} data-ayuda={ayuda}>
      <h2 className="font-bold">{titulo}</h2>
      {ranking.length === 0 ? (
        <p className="text-sm text-texto-suave">{vacio}</p>
      ) : (
        <ol className="space-y-2">
          {ranking.map((p, i) => (
            <li key={`${p.nombre}-${i}`} className="space-y-1 text-sm">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{i + 1}. {p.nombre}</span>
                <span className="shrink-0 font-semibold tabular-nums">{p.unidades} u.</span>
              </div>
              <div className="h-1.5 rounded-full bg-superficie-suave" aria-hidden="true">
                <div className={`h-1.5 rounded-full ${tono === "marca" ? "bg-marca" : "bg-aviso-borde"}`} style={{ width: `${(p.unidades / maximo) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Tarjeta>
  );
}

export function MetodosPago({ metodos, className = "" }: { metodos: DatosDashboard["metodos"]; className?: string }) {
  const pct = metodos ? porcentajes(metodos) : null;
  return (
    <Tarjeta className={`min-w-0 space-y-3 ${className}`} data-ayuda="metodos-pago">
      <h2 className="font-bold">Métodos de pago</h2>
      {!metodos || !pct ? (
        <p className="text-sm text-texto-suave">—</p>
      ) : (
        <ul className="space-y-3">
          {METODOS_DASHBOARD.map((m) => (
            <li key={m} className="space-y-1 text-sm">
              <div className="flex justify-between gap-2">
                <span>{ETIQUETA_METODO[m]}</span>
                <span className="font-semibold tabular-nums">{soles(metodos[m])} · {pct[m]} %</span>
              </div>
              <div className="h-2 rounded-full bg-superficie-suave" aria-hidden="true">
                <div className="h-2 rounded-full bg-marca" style={{ width: `${pct[m]}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-texto-suave">Solo lo ya cobrado (pagos confirmados).</p>
    </Tarjeta>
  );
}

export function Alertas({ alertas, className = "" }: { alertas: Alerta[]; className?: string }) {
  return (
    <Tarjeta className={`min-w-0 space-y-3 ${className}`} data-tour="alertas" data-ayuda="alertas">
      <h2 className="font-bold">Alertas</h2>
      {alertas.length === 0 ? (
        <p className="text-sm text-texto-suave">Todo en orden por ahora.</p>
      ) : (
        <ul className="space-y-2">
          {alertas.slice(0, 8).map((a, i) => <li key={i}><Insignia tono={a.tono} className="text-left">{a.texto}</Insignia></li>)}
        </ul>
      )}
    </Tarjeta>
  );
}

const ESTILO_MESA = {
  LIBRE: { clase: "border-borde bg-superficie text-texto-suave", texto: "Libre" },
  OCUPADA: { clase: "border-info-borde bg-info-fondo text-info-texto", texto: "Ocupada" },
  ESPERA_PAGO: { clase: "border-aviso-borde bg-aviso-fondo text-aviso-texto", texto: "Espera pago" },
} as const;

export function MesasVivo({ mesas, className = "" }: { mesas: NonNullable<DatosDashboard["enVivo"]>["mesas"]; className?: string }) {
  const cuenta = contarMesas(mesas);
  return (
    <Tarjeta className={`min-w-0 space-y-3 ${className}`} data-ayuda="mesas-en-vivo">
      <h2 className="font-bold">Mesas en vivo</h2>
      <p className="flex flex-wrap gap-2 text-sm">
        {(["LIBRE", "OCUPADA", "ESPERA_PAGO"] as const).map((e) => (
          <span key={e} className={`rounded-full border px-2.5 py-0.5 font-semibold tabular-nums ${ESTILO_MESA[e].clase}`}>
            {ESTILO_MESA[e].texto}: {cuenta[e]}
          </span>
        ))}
      </p>
      {mesas.length === 0 ? (
        <p className="text-sm text-texto-suave">Sin mesas registradas.</p>
      ) : (
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {mesas.map((m) => (
            <li key={m.id} className={`rounded-xl border p-1.5 text-center text-xs ${ESTILO_MESA[m.estado].clase}`}>
              <span className="block text-base font-bold tabular-nums">{m.numero}</span>
              <span className="sr-only">Mesa {m.numero}: </span>{ESTILO_MESA[m.estado].texto}
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}
