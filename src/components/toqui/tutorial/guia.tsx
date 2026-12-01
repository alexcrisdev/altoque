"use client";

// US-154: modos de guía de Toqui para cualquier panel: tutoriales paso a paso, bienvenida,
// «Primeros pasos» con barra de avance y lupa «¿Qué es esto?». Recibe los datos del panel
// (ConfigGuia) y no sabe nada del admin ni del cliente.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Boton } from "@/components/ui";
import { clavesGuia, guardarValor, useValorGuardado } from "./almacen";
import {
  agruparPorPantalla, avanzarTour, iniciarTour, leerLista, llegoAlPaso, marcarHecho, marcarPerdido, progresoPrimerosPasos,
  type EstadoTour,
} from "./logica";
import { GloboToqui, TourToqui } from "./tour";
import type { ConfigGuia, Tutorial } from "./tipos";
import "./tutorial.css";

const BOTON_CHICO = "px-3 py-1.5 text-sm font-semibold";

type Opciones = {
  /** ¿Está abierto el chat? (la bienvenida no aparece encima del chat). */
  chatAbierto: boolean;
  cerrarChat: () => void;
  /** Devuelve el foco a Toqui al salir de un tutorial o de la lupa. */
  devolverFoco: () => void;
  /** Nombre del asistente (para los textos). */
  nombre: string;
};

export type Guia = ReturnType<typeof useGuia>;

export function useGuia(config: ConfigGuia | undefined, opciones: Opciones) {
  const router = useRouter();
  const ruta = usePathname();
  // Las funciones de quien usa la guía cambian en cada render: se leen siempre las últimas.
  const op = useRef(opciones);
  useEffect(() => { op.current = opciones; });
  const rutaActual = useRef(ruta);
  useEffect(() => { rutaActual.current = ruta; });
  const [tour, setTour] = useState<EstadoTour | null>(null);
  const [modoAyuda, setModoAyuda] = useState(false);
  const [explicacion, setExplicacion] = useState<{ clave: string; el: HTMLElement | null } | null>(null);
  const claves = clavesGuia(config?.clave ?? "altoque:guia");
  const bienvenidaVista = useValorGuardado(claves.bienvenida);
  const hechos = leerLista(useValorGuardado(claves.primerosPasos));
  const lista = config?.primerosPasos ?? [];
  const progreso = progresoPrimerosPasos(lista, hechos);
  const tutorialPorId = (id: string): Tutorial | undefined => config?.tutoriales.find((t) => t.id === id);
  const tutorial = tour ? tutorialPorId(tour.id) : undefined;

  const guiar = (id: string) => {
    const elegido = tutorialPorId(id);
    if (!elegido) return;
    op.current.cerrarChat();
    setModoAyuda(false);
    setExplicacion(null);
    // Cierra las ventanas abiertas (fichas, paneles): el tutorial empieza desde la pantalla.
    document.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((d) => d.close());
    const { estado, navegarA } = iniciarTour(elegido, { ruta: window.location.pathname, busqueda: window.location.search });
    if (navegarA) router.push(navegarA);
    setTour(estado);
  };

  const salir = useCallback(() => {
    setTour(null);
    op.current.devolverFoco();
  }, []);

  function avanzar() {
    if (!tour || !tutorial) return;
    const { estado, navegarA } = avanzarTour(tour, tutorial, rutaActual.current);
    if (navegarA) router.push(navegarA);
    // Terminó un tutorial de «Primeros pasos»: se marca (y se celebra si era el último).
    if (estado.fase === "terminado") {
      const marcado = marcarHecho(lista, hechos, tour.id);
      if (marcado.hechos.length !== hechos.length) guardarValor(claves.primerosPasos, JSON.stringify(marcado.hechos));
      setTour({ ...estado, celebrar: marcado.celebrar });
      return;
    }
    setTour(estado);
  }

  // ---------- Modo «¿Qué es esto?» ----------
  useEffect(() => {
    if (!modoAyuda) return;
    const raiz = document.documentElement;
    raiz.dataset.modoAyuda = "";
    const alTocar = (e: MouseEvent) => {
      const objetivo = e.target as Element;
      if (objetivo.closest("[data-toqui-ui]")) return; // los controles de Toqui sí funcionan
      e.preventDefault();
      e.stopPropagation();
      const el = objetivo.closest<HTMLElement>("[data-ayuda]");
      setExplicacion({ clave: el?.dataset.ayuda ?? "", el });
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setModoAyuda(false);
      setExplicacion(null);
      op.current.devolverFoco();
    };
    document.addEventListener("click", alTocar, true);
    document.addEventListener("keydown", tecla, true);
    return () => {
      delete raiz.dataset.modoAyuda;
      document.removeEventListener("click", alTocar, true);
      document.removeEventListener("keydown", tecla, true);
    };
  }, [modoAyuda]);

  function alternarModoAyuda() {
    setExplicacion(null);
    if (modoAyuda) { setModoAyuda(false); op.current.devolverFoco(); return; }
    op.current.cerrarChat();
    setModoAyuda(true);
  }

  // ---------- Bienvenida (la primera vez) ----------
  const marcarBienvenida = () => guardarValor(claves.bienvenida, "vista");
  const mostrarBienvenida = !!config?.bienvenida && bienvenidaVista === "" && !tour && !modoAyuda && !opciones.chatAbierto;

  const ayuda = explicacion ? config?.ayudas?.[explicacion.clave] : undefined;

  const capa: ReactNode = config ? (
    <>
      {mostrarBienvenida && config.bienvenida && (
        <GloboToqui ancla=".toqui-flotante" etiqueta={`Bienvenida de ${opciones.nombre}`} conAvatar={false} enfocar={false}>
          <p aria-live="polite"><strong>¡Hola! Soy {opciones.nombre}.</strong> {config.bienvenida.pregunta}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Boton tamano="propio" className={BOTON_CHICO} onClick={() => { marcarBienvenida(); guiar(config.bienvenida!.tutorial); }}>Sí</Boton>
            <Boton variante="secundario" tamano="propio" className={BOTON_CHICO} onClick={marcarBienvenida}>Ahora no</Boton>
          </div>
        </GloboToqui>
      )}

      {modoAyuda && (
        <div className="modo-ayuda-barra" data-toqui-ui="" role="status">
          <span>Toca algo con borde punteado y te digo qué es.</span>
          <button type="button" className="modo-ayuda-lupa" aria-pressed="true" aria-label="Salir del modo ¿Qué es esto?" onClick={alternarModoAyuda}>
            <span aria-hidden="true">🔍</span> Salir
          </button>
        </div>
      )}
      {modoAyuda && explicacion && (
        <GloboToqui ancla={explicacion.el} etiqueta="¿Qué es esto?">
          <div aria-live="polite">
            {ayuda ? (
              <>
                <p className="font-bold">{ayuda.titulo}</p>
                <p className="mt-0.5 text-sm">{ayuda.texto}</p>
              </>
            ) : (
              <p className="text-sm">Eso no tiene explicación todavía. Prueba con algo que tenga borde punteado.</p>
            )}
          </div>
          <Boton variante="enlace" tamano="propio" onClick={() => setExplicacion(null)} className="mt-1 px-0 text-sm text-marca-hover">Entendido</Boton>
        </GloboToqui>
      )}

      {tour && tutorial && (
        <TourToqui key={`${tour.id}:${tour.paso}:${tour.fase}`} tutorial={tutorial} estado={tour} acciones={{
          avanzar,
          salir,
          llego: () => setTour((t) => (t ? llegoAlPaso(t) : t)),
          perdido: () => setTour((t) => (t ? marcarPerdido(t) : t)),
          irA: (destino) => { router.push(destino); setTour((t) => (t ? { ...t, navegando: true } : t)); },
          reiniciar: () => guiar(tour.id),
        }} />
      )}
    </>
  ) : null;

  return {
    activa: !!config,
    config,
    tourActivo: !!tour,
    burbuja: mostrarBienvenida,
    modoAyuda,
    alternarModoAyuda,
    guiar,
    /** Pasos escritos en código («Solo explícame»): nunca los genera la IA. */
    pasosDe: (id: string) => tutorialPorId(id)?.pasos.map((p) => p.texto) ?? [],
    tutorialPorId,
    primerosPasos: { lista, hechos, progreso, reiniciar: () => guardarValor(claves.primerosPasos, "[]") },
    verBienvenida: () => { if (config?.bienvenida) guiar(config.bienvenida.tutorial); },
    capa,
  };
}

// ---------- Piezas del chat ----------

export function OfertaTutorial({ id, guia, deshabilitado, alExplicar }: {
  id: string; guia: Guia; deshabilitado: boolean; alExplicar: (id: string) => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <Boton tamano="propio" className={BOTON_CHICO} disabled={deshabilitado} onClick={() => guia.guiar(id)}>Guíame</Boton>
      <Boton variante="secundario" tamano="propio" className={BOTON_CHICO} disabled={deshabilitado} onClick={() => alExplicar(id)}>Solo explícame</Boton>
    </div>
  );
}

export function ListaTutoriales({ guia }: { guia: Guia }) {
  return (
    <div className="mt-2 grid gap-3">
      {agruparPorPantalla(guia.config?.tutoriales ?? []).map(({ grupo, tutoriales }) => (
        <div key={grupo}>
          <p className="text-xs font-bold uppercase tracking-wide text-marca-hover">{grupo}</p>
          <ul className="mt-1 grid gap-1.5">
            {tutoriales.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 text-sm">{t.nombre}</span>
                <Boton variante="secundario" tamano="propio" className="shrink-0 px-2.5 py-1 text-xs font-semibold"
                  aria-label={`Empezar: ${t.nombre}`} onClick={() => guia.guiar(t.id)}>
                  Empezar
                </Boton>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function VistaPrimerosPasos({ guia, idTitulo }: { guia: Guia; idTitulo: string }) {
  const { lista, hechos, progreso, reiniciar } = guia.primerosPasos;
  return (
    <section className="toqui-mensajes" aria-labelledby={idTitulo}>
      <div className="grid gap-3">
        <h3 id={idTitulo} className="font-bold">Primeros pasos</h3>
        <div>
          <div className="h-2.5 rounded-full bg-superficie-suave" role="progressbar" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={progreso.porcentaje} aria-label="Avance de primeros pasos">
            <div className="tour-avance h-2.5 rounded-full bg-exito-texto" style={{ width: `${progreso.porcentaje}%` }} />
          </div>
          <p className="mt-1 text-xs text-texto-suave">{progreso.hechos} de {progreso.total} · {progreso.porcentaje} %</p>
        </div>
        {progreso.completo && (
          <p className="rounded-xl bg-exito-fondo p-3 text-sm font-semibold text-exito-texto">¡Tu restaurante está listo para recibir pedidos!</p>
        )}
        <ul className="grid gap-2">
          {lista.map((p) => {
            const hecho = hechos.includes(p.tutorial);
            return (
              <li key={p.tutorial} className="flex items-center justify-between gap-2 rounded-xl border border-borde px-3 py-1.5">
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <span aria-hidden="true" className={hecho ? "text-exito-texto" : "text-texto-suave"}>{hecho ? "☑" : "☐"}</span>
                  <span className={hecho ? "line-through decoration-1" : ""}>{p.texto}</span>
                  <span className="sr-only">{hecho ? "(hecho)" : "(pendiente)"}</span>
                </span>
                <Boton variante={hecho ? "secundario" : "primario"} tamano="propio" className={`shrink-0 ${BOTON_CHICO}`}
                  aria-label={`${hecho ? "Repetir" : "Empezar"}: ${p.texto}`} onClick={() => guia.guiar(p.tutorial)}>
                  {hecho ? "Repetir" : "Empezar"}
                </Boton>
              </li>
            );
          })}
        </ul>
        <Boton variante="enlace" tamano="propio" className="justify-self-start px-0 text-sm" onClick={reiniciar}>Reiniciar lista</Boton>
      </div>
    </section>
  );
}
