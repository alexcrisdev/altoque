// US-155 (Dashboard personalizable): dibuja las tarjetas visibles en el orden que eligió la persona.
// Las 5 cifras van juntas en una fila compacta (donde aparece la primera). Usa los bloques que ya
// existen. Para cada tarjeta oculta deja una marca invisible (data-tour-oculto): si un tutorial busca
// esa tarjeta, Toqui avisa «Esta tarjeta está oculta: actívala en ⚙ Personalizar» en vez de trabarse.
import { Suspense, type ReactNode } from "react";
import { MensajeEstado, Tarjeta } from "@/components/ui";
import { consultarActividadDiaAction } from "../actividad-actions";
import { ActividadVista } from "../actividad-vista";
import type { ConsultaDashboard } from "../dashboard-consultas";
import { MapaCalorPanel } from "../mapa-calor-panel";
import { nombreAnterior } from "../periodo-logica";
import { IDS_TARJETAS, tarjeta, type IdTarjeta } from "../tarjetas";
import { Alertas, GraficoVentas, Indicadores, ListaRanking, MesasVivo, MetodosPago } from "./bloques";
import { PlegadoPerezoso } from "./plegado-perezoso";
import { ComoSeCalculan, Plegado, TiemposPorEtapa } from "./plegados";
import { MarcoResumen, ResumenIASeccion } from "./resumen-ia";

type Lista = Extract<ConsultaDashboard, { ok: true }>;

async function Actividad() {
  return <ActividadVista resultado={await consultarActividadDiaAction()} />;
}

/** data-tour de cada tarjeta (para avisar si un tutorial la busca y está oculta). */
const TOUR_DE: Partial<Record<IdTarjeta, string>> = { "resumen-ia": "resumen-ia", grafico: "grafico", alertas: "alertas" };

export function TarjetasDashboard({ c, consulta }: { c: Lista; consulta: Promise<ConsultaDashboard> }) {
  const { datos, periodo, visibles } = c;
  const cifras = visibles.filter((id) => tarjeta(id).cifra);
  const ancho = (clase: string) => `min-w-0 ${clase}`;

  const bloque = (id: IdTarjeta): ReactNode => {
    switch (id) {
      case "resumen-ia":
        return (
          <div key={id} className="tarjeta-completa">
            {/* key por período: al cambiar muestra «Preparando el resumen…» y no frena el resto. */}
            <Suspense key={`${periodo.tipo}:${periodo.desde}:${periodo.hasta}`}
              fallback={<MarcoResumen><p className="text-sm text-texto-suave" role="status">Preparando el resumen…</p></MarcoResumen>}>
              <ResumenIASeccion consulta={consulta} />
            </Suspense>
          </div>
        );
      case "grafico":
        return (
          <Tarjeta key={id} className={ancho("tarjeta-grande space-y-2")} data-tour="grafico" data-ayuda="grafico">
            <h2 className="font-bold">{datos.serie.tipo === "hora" ? "Ventas por hora (hoy)" : "Ventas por día"}</h2>
            <GraficoVentas serie={datos.serie} />
          </Tarjeta>
        );
      case "top":
        return <ListaRanking key={id} titulo="Top 5 más vendidos" ranking={datos.top} vacio="Aún no hay platos vendidos en este período."
          data-ayuda="top5" className="tarjeta-media" />;
      case "menos-vendidos":
        return <ListaRanking key={id} titulo="Los 5 menos vendidos" ranking={datos.menos} vacio="Sin productos activos." tono="suave"
          data-ayuda="menos-vendidos" className="tarjeta-media" />;
      case "metodos-pago":
        return <MetodosPago key={id} metodos={datos.metodos} className="tarjeta-media" />;
      case "alertas":
        return datos.enVivo ? <Alertas key={id} alertas={datos.enVivo.alertas} className="tarjeta-media" /> : null;
      case "mesas-vivo":
        return datos.enVivo ? <MesasVivo key={id} mesas={datos.enVivo.mesas} className="tarjeta-completa" /> : null;
      case "mapa-calor":
        return <div key={id} className="tarjeta-completa"><PlegadoPerezoso titulo="Mapa de calor" data-ayuda="mapa-calor"><MapaCalorPanel /></PlegadoPerezoso></div>;
      case "tiempos-etapa":
        return <div key={id} className="tarjeta-completa"><Plegado titulo="Tiempos de cocina por etapa"><TiemposPorEtapa tiempos={datos.tiempos} /></Plegado></div>;
      case "actividad":
        return (
          <div key={id} className="tarjeta-completa">
            <Plegado titulo="Actividad y tiempos de hoy">
              <Suspense fallback={<MensajeEstado tipo="cargando" titulo="Cargando actividad…" />}><Actividad /></Suspense>
            </Plegado>
          </div>
        );
      case "como-se-calculan":
        return <div key={id} className="tarjeta-completa"><Plegado titulo="¿Cómo se calculan?"><ComoSeCalculan /></Plegado></div>;
      default:
        return null;
    }
  };

  const elementos: ReactNode[] = [];
  let cifrasPuestas = false;
  for (const id of visibles) {
    if (tarjeta(id).cifra) {
      if (!cifrasPuestas) {
        elementos.push(<div key="cifras" className="tarjeta-completa"><Indicadores datos={datos} anterior={nombreAnterior(periodo)} visibles={cifras} /></div>);
        cifrasPuestas = true;
      }
      continue;
    }
    elementos.push(bloque(id));
  }

  const ocultas = IDS_TARJETAS.filter((id) => !visibles.includes(id));
  const marcas = [
    ...ocultas.flatMap((id) => (TOUR_DE[id] ? [TOUR_DE[id]!] : [])),
    ...(cifras.length === 0 ? ["indicadores"] : []),
  ];

  return (
    <>
      {elementos.length === 0 ? (
        <MensajeEstado tipo="vacio" titulo="No hay tarjetas para este período." descripcion="Las que elegiste solo se ven en «Hoy». Cámbialas en ⚙ Personalizar." />
      ) : (
        <div className="tarjetas-dashboard">{elementos}</div>
      )}
      {marcas.map((m) => <span key={m} hidden data-tour-oculto={m} />)}
    </>
  );
}
