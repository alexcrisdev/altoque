// US-155: «Resumen de IA» arriba del Dashboard. La base calcula los números y Claude solo los
// explica (ver src/features/ia/resumen-dashboard). Si la IA falla o está en su límite, el
// Dashboard se ve igual y aquí dice «Resumen no disponible por ahora».
import { Insignia, Tarjeta } from "@/components/ui";
import { consultarResumen, type ConsultaDashboard } from "../dashboard-consultas";
import { actualizarResumenAction } from "../dashboard-actions";
import { BotonActualizarResumen, BotonPreguntarToqui } from "./botones-resumen";

const hora = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function MarcoResumen({ children, pie }: { children: React.ReactNode; pie?: React.ReactNode }) {
  return (
    <Tarjeta tono="info" relleno="compacto" className="resumen-ia flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      data-tour="resumen-ia" data-ayuda="resumen-ia">
      <div className="min-w-0 space-y-1" aria-live="polite">
        <h2 className="flex flex-wrap items-center gap-2 font-bold text-info-texto">
          <span aria-hidden="true">✨</span> Resumen de IA
        </h2>
        {children}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <BotonPreguntarToqui />
        {pie}
      </div>
    </Tarjeta>
  );
}

export async function ResumenIASeccion({ consulta }: { consulta: Promise<ConsultaDashboard> }) {
  const datos = await consulta;
  if (!datos.ok) return null;
  const resumen = await consultarResumen(datos);
  const { periodo } = datos;
  const actualizar = (
    <form action={actualizarResumenAction}>
      {periodo.tipo === "7d" || periodo.tipo === "30d" ? <input type="hidden" name="periodo" value={periodo.tipo} /> : null}
      {periodo.tipo === "rango" && <>
        <input type="hidden" name="desde" value={periodo.desde} />
        <input type="hidden" name="hasta" value={periodo.hasta} />
      </>}
      <BotonActualizarResumen />
    </form>
  );
  return (
    <MarcoResumen pie={actualizar}>
      {resumen?.ok ? (
        <>
          <p className="max-w-3xl text-sm text-texto">{resumen.texto}</p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-texto-suave">
            {resumen.simulada && <Insignia tono="neutro" className="px-2 py-0">modo prueba</Insignia>}
            Los números los calcula AlToque; la IA solo los explica · {hora.format(new Date(resumen.generado))}
          </p>
        </>
      ) : (
        <p className="text-sm text-texto-suave">Resumen no disponible por ahora. Los números de abajo están al día.</p>
      )}
    </MarcoResumen>
  );
}
