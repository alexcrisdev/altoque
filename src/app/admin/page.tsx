import { Suspense } from "react";
import { Boton, BotonEnlace, EncabezadoPantalla, MensajeEstado } from "@/components/ui";
import { ActualizacionAutomatica } from "@/components/actualizacion-automatica";
import { cerrarSesion } from "@/features/auth/actions";
import { consultarDashboard, type ConsultaDashboard } from "@/features/dashboard/dashboard-consultas";
import { textoAlcance } from "@/features/dashboard/periodo-logica";
import { PersonalizarDashboard } from "@/features/dashboard/vista/personalizar";
import { SelectorPeriodo } from "@/features/dashboard/vista/selector-periodo";
import { TarjetasDashboard } from "@/features/dashboard/vista/tarjetas-dashboard";
import { AlcancePeriodo, ContenidoPeriodo, ZonaPeriodo } from "@/features/dashboard/vista/zona-periodo";
import "@/features/dashboard/vista/dashboard.css";

// US-155: Dashboard único. Une «Resumen» (US-099) y «Reportes»: período Hoy (en vivo), 7 días,
// 30 días o fechas (en la URL), 5 indicadores con ▲▼, gráfico con el pico, platos, pagos,
// alertas y el resumen de IA arriba. /admin/reportes redirige aquí (src/lib/redirecciones-admin.ts).
// Personalizable: cada dueño o admin elige qué tarjetas ve y en qué orden (⚙ Personalizar o Toqui);
// solo se consulta lo de las tarjetas visibles.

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
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <SelectorPeriodo
              tipo={c.ok ? c.periodo.tipo : null}
              desde={c.ok ? c.periodo.desde : c.desde}
              hasta={c.ok ? c.periodo.hasta : c.hasta}
              hoy={c.ok ? c.periodo.hoy : c.hoy}
            />
          </div>
          <PersonalizarDashboard tarjetas={c.tarjetas} enHoy={c.ok && c.periodo.tipo === "hoy"} />
        </div>
        <AlcancePeriodo texto={c.ok ? textoAlcance(c.periodo) : ""} />
      </section>

      <ContenidoPeriodo>
      {!c.ok ? (
        <MensajeEstado tipo="error" titulo="Revisa las fechas" descripcion={c.error} />
      ) : (
        <>
          {c.periodo.tipo === "hoy" && <ActualizacionAutomatica segundos={20} />}
          <TarjetasDashboard c={c} consulta={consulta} />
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
