// US-157: «Mesas en vivo» junto al plano del admin: cuántas mesas hay libres, ocupadas o esperando
// pago, y la lista con su estado. Usa los mismos estados que el plano (preparar-plano.ts).
import { Tarjeta } from "../../components/ui"; // relativo: lo importan las pruebas unitarias
import type { MesaPlano } from "./preparar-plano";
import { disposicionMesa, SILLAS_POR_DEFECTO, type FormaMesa } from "./sillas";

type EstadoVivo = MesaPlano["estado"];

const ESTILO: Record<EstadoVivo, string> = {
  libre: "border-borde bg-superficie text-texto-suave",
  ocupada: "border-info-borde bg-info-fondo text-info-texto",
  espera: "border-aviso-borde bg-aviso-fondo text-aviso-texto",
  inactiva: "border-dashed border-borde bg-superficie-suave text-texto-suave",
};
export const TEXTO_VIVO: Record<EstadoVivo, string> = { libre: "Libre", ocupada: "Ocupada", espera: "Espera pago", inactiva: "Inactiva" };

/** «3 libres · 1 ocupada · 0 espera pago» (solo mesas activas). */
export function resumenMesasEnVivo(mesas: readonly Pick<MesaPlano, "estado">[]): string {
  const contar = (estado: EstadoVivo) => mesas.filter((m) => m.estado === estado).length;
  const libres = contar("libre");
  const ocupadas = contar("ocupada");
  return `${libres} ${libres === 1 ? "libre" : "libres"} · ${ocupadas} ${ocupadas === 1 ? "ocupada" : "ocupadas"} · ${contar("espera")} espera pago`;
}

/** Mesa vista desde arriba, con el mismo reparto de sillas que el plano 3D. */
export function IconoMesa({ forma = "ROUND", sillas = SILLAS_POR_DEFECTO, className = "" }: { forma?: FormaMesa; sillas?: number; className?: string }) {
  const d = disposicionMesa(sillas);
  const redonda = forma === "ROUND" && d.mesas.length === 1;
  return (
    <svg viewBox="-60 -60 120 120" aria-hidden="true" className={`shrink-0 ${className}`}>
      {d.sillas.map((s, i) => (
        <rect key={i} x={s.x - d.silla / 2} y={s.y - d.silla / 2} width={d.silla} height={d.silla} rx={3} className="fill-marino" />
      ))}
      {d.mesas.map((m, i) => redonda
        ? <circle key={i} cx={m.x} cy={m.y} r={d.tablero / 2} className="fill-marca-suave stroke-marca" strokeWidth="4" />
        : <rect key={i} x={m.x - d.tablero / 2} y={m.y - d.tablero / 2} width={d.tablero} height={d.tablero} rx={3} className="fill-marca-suave stroke-marca" strokeWidth="4" />)}
    </svg>
  );
}

export function MesasEnVivo({ mesas }: { mesas: MesaPlano[] }) {
  const ordenadas = [...mesas].sort((a, b) => a.numero - b.numero);
  return (
    <Tarjeta relleno="compacto" className="mesas-en-vivo min-w-0 space-y-3" data-tour="mesas-en-vivo" data-ayuda="mesas-en-vivo">
      <div>
        <h3 className="flex items-center gap-2 font-bold"><span className="punto-vivo" aria-hidden="true" /> Mesas en vivo</h3>
        <p className="text-xs text-texto-suave">{resumenMesasEnVivo(mesas.filter((m) => m.activa))}</p>
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2" aria-label="Estado de cada mesa">
        {ordenadas.map((m) => (
          <li key={m.id} className={`flex min-w-0 items-center gap-2 rounded-xl border p-2 text-xs font-semibold ${ESTILO[m.estado]}`}>
            <IconoMesa forma={m.forma} sillas={m.sillas} className="size-8" />
            <span className="min-w-0">
              <span className="block text-sm font-bold text-texto">Mesa {m.numero}</span>
              {TEXTO_VIVO[m.estado]}
            </span>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}
