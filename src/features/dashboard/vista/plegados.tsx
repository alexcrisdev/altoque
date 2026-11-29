// US-155: secciones plegadas al final del Dashboard (antes estaban en Reportes y en el Resumen).
// Aprobado por Alexander: Mapa de calor, Tiempos por etapa, Actividad y tiempos (solo Hoy) y
// «¿Cómo se calculan?». Se quitaron «Pedidos por estado», «Cuentas pagadas» y «Preparar mañana».
import type { ReactNode } from "react";
import { MensajeEstado, Tarjeta } from "@/components/ui";
import type { ResumenTiempos } from "../tiempos-cocina-logica";
import { MINIMO_PEDIDOS_PARA_COMPARAR } from "../tiempos-cocina-logica";

export function Plegado({ titulo, children, "data-ayuda": ayuda }: { titulo: string; children: ReactNode; "data-ayuda"?: string }) {
  return (
    <details className="ayuda-discreta actividad-desplegable" data-ayuda={ayuda}>
      <summary className="min-h-11 py-2 font-semibold text-marca">{titulo}</summary>
      <div className="space-y-4 pb-2">{children}</div>
    </details>
  );
}

function minutos(ms: number): string {
  return `${(ms / 60000).toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} min`;
}

export function TiemposPorEtapa({ tiempos }: { tiempos: ResumenTiempos | null }) {
  if (!tiempos) return <MensajeEstado tipo="error" titulo="No pudimos mostrar los tiempos por etapa" />;
  const etapas = tiempos.etapas;
  if (!etapas) return <MensajeEstado tipo="vacio" titulo="No hay tiempos por etapa en este período" />;
  return (
    <>
      <p className="text-sm text-texto-suave">
        Cada etapa empieza en el período elegido (hora de Lima). La mediana es el tiempo central y el P90 el tiempo en el
        que terminó al menos el 90 % de los pedidos medidos.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {([
          ["Espera de pago", "Hasta que el pago habilita la preparación.", etapas.pago],
          ["Preparación", "Desde el primer ingreso a cocina hasta el último Listo.", etapas.preparacion],
          ["Entrega", "Desde el último Listo hasta la entrega.", etapas.entrega],
        ] as const).map(([titulo, descripcion, etapa]) => (
          <Tarjeta key={titulo} relleno="compacto">
            <h3 className="font-bold">{titulo}</h3>
            <p className="mt-1 text-sm text-texto-suave">{descripcion}</p>
            <p className="mt-2 text-sm tabular-nums">Pedidos medidos: {etapa.pedidos}</p>
            {etapa.pedidos < MINIMO_PEDIDOS_PARA_COMPARAR || etapa.medianaMs === null || etapa.p90Ms === null ? (
              <p className="mt-1 text-sm text-texto-suave">Datos insuficientes. Se necesitan {MINIMO_PEDIDOS_PARA_COMPARAR} pedidos medidos.</p>
            ) : (
              <dl className="mt-1 grid grid-cols-2 gap-2 text-sm tabular-nums">
                <div><dt className="text-texto-suave">Mediana</dt><dd className="font-bold">{minutos(etapa.medianaMs)}</dd></div>
                <div><dt className="text-texto-suave">P90</dt><dd className="font-bold">{minutos(etapa.p90Ms)}</dd></div>
              </dl>
            )}
          </Tarjeta>
        ))}
      </div>

      <Tabla
        titulo="Pedidos que incluyen este plato"
        nota="Se mide la preparación del pedido completo. Cada plato cuenta una vez por pedido."
        columnas={["Plato", "Pedidos medidos", "Mediana", "P90"]}
        filas={etapas.porPlato.toSorted((a, b) => {
          const aOk = a.pedidos >= MINIMO_PEDIDOS_PARA_COMPARAR;
          const bOk = b.pedidos >= MINIMO_PEDIDOS_PARA_COMPARAR;
          if (aOk !== bOk) return Number(bOk) - Number(aOk);
          if (aOk && bOk) return (b.medianaMs ?? 0) - (a.medianaMs ?? 0);
          return a.nombre.localeCompare(b.nombre, "es");
        }).map((f) => ({
          nombre: f.nombre, pedidos: f.pedidos,
          valores: f.pedidos < MINIMO_PEDIDOS_PARA_COMPARAR || f.medianaMs === null || f.p90Ms === null ? null : [minutos(f.medianaMs), minutos(f.p90Ms)],
        }))}
      />
      {([["Preparación por día", tiempos.porDia], ["Preparación por franja horaria", tiempos.porFranja]] as const).map(([titulo, filas]) => filas.length > 0 && (
        <Tabla key={titulo} titulo={titulo} columnas={["Grupo", "Pedidos", "Promedio", "Máximo"]}
          filas={filas.map((f) => ({
            nombre: f.nombre, pedidos: f.pedidos,
            valores: f.pedidos < MINIMO_PEDIDOS_PARA_COMPARAR ? null : [minutos(f.promedioMs), minutos(f.maximoMs)],
          }))} />
      ))}
    </>
  );
}

function Tabla({ titulo, nota, columnas, filas }: {
  titulo: string; nota?: string; columnas: readonly string[];
  filas: { nombre: string; pedidos: number; valores: [string, string] | null }[];
}) {
  return (
    <Tarjeta relleno="compacto">
      <div role="region" aria-label={titulo} tabIndex={0} className="tabla-gestion overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="pb-2 text-left font-bold">{titulo}{nota && <span className="block text-sm font-normal text-texto-suave">{nota}</span>}</caption>
          <thead><tr>{columnas.map((c) => <th key={c} scope="col" className="p-2">{c}</th>)}</tr></thead>
          <tbody>
            {filas.length === 0 ? (
              <tr><td colSpan={columnas.length} className="p-2 text-texto-suave">Sin pedidos medidos en este período.</td></tr>
            ) : filas.map((f) => (
              <tr key={f.nombre} className="border-t border-borde">
                <th scope="row" className="p-2 font-medium">{f.nombre}</th>
                <td className="p-2 tabular-nums">{f.pedidos}</td>
                {f.valores ? <><td className="p-2 tabular-nums">{f.valores[0]}</td><td className="p-2 tabular-nums">{f.valores[1]}</td></>
                  : <td colSpan={2} className="p-2 text-texto-suave">Datos insuficientes</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Tarjeta>
  );
}

export function ComoSeCalculan() {
  return (
    <div className="space-y-3 text-sm text-texto-suave">
      <p><strong className="text-texto">Ventas:</strong> suma de los pagos confirmados del período (hora de Lima). No cuentan pagos pendientes o fallidos, ni pedidos de prueba, ni lo pagado por pedidos cancelados.</p>
      <p><strong className="text-texto">Pedidos:</strong> pedidos creados en el período, sin cancelados ni de prueba.</p>
      <p><strong className="text-texto">Ticket promedio:</strong> ventas ÷ cuentas pagadas (mesas o pedidos para llevar con al menos un pago confirmado). Redondeado al céntimo.</p>
      <p><strong className="text-texto">Satisfacción:</strong> promedio de estrellas del servicio que dejaron los clientes. Sin opiniones no hay número (no es 0).</p>
      <p><strong className="text-texto">Tiempo de cocina:</strong> promedio de preparación de los pedidos listos. Aquí bajar es bueno (flecha verde).</p>
      <p><strong className="text-texto">▲▼:</strong> cambio frente al período anterior del mismo largo. Hoy se compara con ayer hasta la misma hora; 7 y 30 días son días completos (terminan ayer). Si el período anterior no tiene datos dice «Sin comparación».</p>
      <p><strong className="text-texto">Menos vendidos:</strong> solo productos activos, incluidos los que no se vendieron (0 u.).</p>
      <p><strong className="text-texto">Resumen de IA:</strong> los números los calcula AlToque; la IA solo los explica. Se guarda 30 minutos en Hoy y una vez en los períodos que ya terminaron.</p>
    </div>
  );
}
