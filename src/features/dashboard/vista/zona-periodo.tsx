"use client";

// US-155: respuesta inmediata al cambiar de período. El botón tocado se marca al instante, el
// texto bajo el selector dice «Cargando…» y los indicadores y el gráfico se atenúan (sin cambiar de
// tamaño) hasta que llegan los datos nuevos. Se usa una transición (useTransition + router.push)
// porque el estado lo comparten el selector y el contenido; useLinkStatus solo vale dentro de cada
// enlace y se salta si la página ya estaba precargada. Mientras carga, se ve la pantalla anterior.
import { useRouter } from "next/navigation";
import { createContext, use, useState, useTransition, type ReactNode } from "react";
import type { TipoPeriodo } from "../periodo-logica";

type EstadoPeriodo = { pendiente: boolean; destino: TipoPeriodo | null; ir: (href: string, destino: TipoPeriodo) => void };
const Contexto = createContext<EstadoPeriodo>({ pendiente: false, destino: null, ir: () => {} });

export function ZonaPeriodo({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [destino, setDestino] = useState<TipoPeriodo | null>(null);
  const ir = (href: string, nuevo: TipoPeriodo) => {
    setDestino(nuevo); // se marca al instante (fuera de la transición)
    iniciar(() => router.push(href, { scroll: false }));
  };
  return <Contexto value={{ pendiente, destino: pendiente ? destino : null, ir }}>{children}</Contexto>;
}

export const usePeriodo = () => use(Contexto);

/** Texto bajo el selector: el alcance del período, o «Cargando…» mientras llegan los datos. */
export function AlcancePeriodo({ texto }: { texto: string }) {
  const { pendiente } = usePeriodo();
  return (
    <p role="status" className="min-h-5 text-sm text-texto-suave">
      {pendiente ? <span className="font-semibold text-marca-hover">Cargando…</span> : texto}
    </p>
  );
}

/** Indicadores, gráfico y demás: atenuados mientras carga, con aria-busy para lectores de pantalla. */
export function ContenidoPeriodo({ children }: { children: ReactNode }) {
  const { pendiente } = usePeriodo();
  return (
    <div aria-busy={pendiente} className="contenido-periodo space-y-4" data-cargando={pendiente || undefined}>
      {children}
    </div>
  );
}
