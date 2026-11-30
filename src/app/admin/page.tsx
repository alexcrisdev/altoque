import { Suspense } from "react";
import { Boton, BotonEnlace, EncabezadoPantalla, MensajeEstado } from "@/components/ui";
import { ActualizacionAutomatica } from "@/components/actualizacion-automatica";
import { cerrarSesion } from "@/features/auth/actions";
import { consultarActividadDiaAction } from "@/features/dashboard/actividad-actions";
import { ActividadVista } from "@/features/dashboard/actividad-vista";
import { consultarDashboard, type ConsultaDashboard } from "@/features/dashboard/dashboard-consultas";
import { MapaCalorPanel } from "@/features/dashboard/mapa-calor-panel";
import { nombreAnterior, textoAlcance } from "@/features/dashboard/periodo-logica";
import { Alertas, GraficoVentas, Indicadores, ListaRanking, MesasVivo, MetodosPago } from "@/features/dashboard/vista/bloques";
import { PlegadoPerezoso } from "@/features/dashboard/vista/plegado-perezoso";
import { ComoSeCalculan, Plegado, TiemposPorEtapa } from "@/features/dashboard/vista/plegados";
import { MarcoResumen, ResumenIASeccion } from "@/features/dashboard/vista/resumen-ia";
import { SelectorPeriodo } from "@/features/dashboard/vista/selector-periodo";
import { AlcancePeriodo, ContenidoPeriodo, ZonaPeriodo } from "@/features/dashboard/vista/zona-periodo";
import { Tarjeta } from "@/components/ui";
import "@/features/dashboard/vista/dashboard.css";

// US-155: Dashboard único. Une «Resumen» (US-099) y «Reportes»: período Hoy (en vivo), 7 días,
// 30 días o fechas (en la URL), 5 indicadores con ▲▼, gráfico con el pico, platos, pagos,
// alertas y el resumen de IA arriba. /admin/reportes redirige aquí (src/lib/redirecciones-admin.ts).

async function Actividad() {
  return <ActividadVista resultado={await consultarActividadDiaAction()} />;
}

async function Dashboard({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  const parametros = await searchParams;
  const consulta: Promise<ConsultaDashboard> = consultarDashboard(parametros);
  const c = await consulta;
  const csv = c.ok && c.esDueno
    ? `/api/admin/reportes/ventas?desde=${c.periodo.desde}&hasta=${c.periodo.hasta}`
    : null;

  return (
    <>
      <div data-tour="pantalla-dashboard">
        <EncabezadoPantalla
          titulo="Dashboard"
          subtitulo="Ventas, pedidos y reportes de tu restaurante en un solo lugar."
          acciones={<>
            {csv && <BotonEnlace href={csv} variante="secundario" data-ayuda="descargar-csv">Descargar CSV</BotonEnlace>}
            <form action={cerrarSesion}>
              <Boton type="submit" variante="secundario" className="boton-cerrar-sesion">Cerrar sesión</Boton>
            </form>
          </>}
        />
      </div>

      <ZonaPeriodo>
      <section aria-label="Período" className="space-y-2">
        <SelectorPeriodo
          tipo={c.ok ? c.periodo.tipo : null}
          desde={c.ok ? c.periodo.desde : c.desde}
          hasta={c.ok ? c.periodo.hasta : c.hasta}
          hoy={c.ok ? c.periodo.hoy : c.hoy}
        />
        <AlcancePeriodo texto={c.ok ? textoAlcance(c.periodo) : ""} />
      </section>

      <ContenidoPeriodo>
      {!c.ok ? (
        <MensajeEstado tipo="error" titulo="Revisa las fechas" descripcion={c.error} />
      ) : (
        <>
          {c.periodo.tipo === "hoy" && <ActualizacionAutomatica segundos={20} />}
          {/* US-155: key por período. Al cambiar de período es un bloque nuevo: muestra «Preparando el
              resumen…» y no frena el resto (sin key, el cambio esperaba también a la IA). */}
          <Suspense key={`${c.periodo.tipo}:${c.periodo.desde}:${c.periodo.hasta}`}
            fallback={<MarcoResumen><p className="text-sm text-texto-suave" role="status">Preparando el resumen…</p></MarcoResumen>}>
            <ResumenIASeccion consulta={consulta} />
          </Suspense>

          <Indicadores datos={c.datos} anterior={nombreAnterior(c.periodo)} />

          <div className="grid gap-4 lg:grid-cols-6">
            <Tarjeta className="min-w-0 space-y-2 lg:col-span-4" data-tour="grafico" data-ayuda="grafico">
              <h2 className="font-bold">{c.datos.serie.tipo === "hora" ? "Ventas por hora (hoy)" : "Ventas por día"}</h2>
              <GraficoVentas serie={c.datos.serie} />
            </Tarjeta>
            {c.datos.enVivo
              ? <Alertas alertas={c.datos.enVivo.alertas} className="lg:col-span-2" />
              : <MetodosPago metodos={c.datos.metodos} className="lg:col-span-2" />}
            <ListaRanking titulo="Top 5 más vendidos" ranking={c.datos.top} vacio="Aún no hay platos vendidos en este período."
              data-ayuda="top5" className={c.datos.enVivo ? "lg:col-span-2" : "lg:col-span-3"} />
            <ListaRanking titulo="Los 5 menos vendidos" ranking={c.datos.menos} vacio="Sin productos activos." tono="suave"
              data-ayuda="menos-vendidos" className={c.datos.enVivo ? "lg:col-span-2" : "lg:col-span-3"} />
            {c.datos.enVivo && <MetodosPago metodos={c.datos.metodos} className="lg:col-span-2" />}
            {c.datos.enVivo && <MesasVivo mesas={c.datos.enVivo.mesas} className="lg:col-span-6" />}
          </div>

          <div className="space-y-3">
            <PlegadoPerezoso titulo="Mapa de calor" data-ayuda="mapa-calor"><MapaCalorPanel /></PlegadoPerezoso>
            <Plegado titulo="Tiempos de cocina por etapa"><TiemposPorEtapa tiempos={c.datos.tiempos} /></Plegado>
            {c.periodo.tipo === "hoy" && (
              <Plegado titulo="Actividad y tiempos de hoy">
                <Suspense fallback={<MensajeEstado tipo="cargando" titulo="Cargando actividad…" />}><Actividad /></Suspense>
              </Plegado>
            )}
            <Plegado titulo="¿Cómo se calculan?"><ComoSeCalculan /></Plegado>
          </div>
        </>
      )}
      </ContenidoPeriodo>
      </ZonaPeriodo>
    </>
  );
}

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <main id="contenido-principal" className="dashboard-unico mx-auto w-full max-w-6xl space-y-4 px-4 py-6 sm:px-6">
      <Suspense fallback={<MensajeEstado tipo="cargando" titulo="Cargando Dashboard…" />}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
