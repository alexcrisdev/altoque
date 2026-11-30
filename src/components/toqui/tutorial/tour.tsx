"use client";

// US-154: motor ÚNICO de tutoriales de Toqui (sirve para cualquier panel: recibe el tutorial).
// Oscurece la pantalla, resalta el elemento del paso (data-tour="…") y espera a que la persona lo
// toque o lo complete. Si el elemento vive dentro de una ventana (<dialog> modal), todo se dibuja
// DENTRO de esa ventana: lo que queda fuera de una ventana modal no se puede tocar.
// Las decisiones (avanzar, cambiar de ruta, elemento que falta, Escape) están en logica.ts.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Boton } from "@/components/ui";
import { PersonajeToqui } from "../personaje";
import {
  elementoPerdido, esNavegable, mensajePerdido, rutaDelPaso, saltarOpcional, selectorDe, selectorDelPaso, selectorOculto,
  situacionDelPaso, type EstadoTour,
} from "./logica";

/** US-155: ¿la pantalla marcó este objetivo como tarjeta oculta del Dashboard? */
function tarjetaOculta(objetivo: string | undefined): boolean {
  const selector = selectorOculto(objetivo);
  return !!selector && typeof document !== "undefined" && !!document.querySelector(selector);
}
import type { PasoTutorial, Tutorial } from "./tipos";

const HOLGURA = 6;
const SEPARACION = 16;
const BOTON_CHICO = "px-3 py-1.5 text-sm font-semibold";

/** Primer elemento visible (las pantallas ocultas por Next siguen en la página, pero sin tamaño). */
export function primeroVisible(selector: string | null): HTMLElement | null {
  if (!selector) return null;
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Coloca a Toqui y su globo sin tapar el elemento: al costado si hay espacio (escritorio);
// si no, encima o debajo (celular) y, como último recurso, abajo de la pantalla.
function colocarJunto(r: DOMRect | null, u: HTMLElement) {
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  const uw = u.offsetWidth;
  const uh = u.offsetHeight;
  let left = (vw - uw) / 2;
  let top = (vh - uh) / 2;
  if (r) {
    const alto = Math.min(Math.max(r.top, 8), vh - uh - 8);
    const ancho = Math.min(Math.max(r.left, 8), vw - uw - 8);
    if (r.left - SEPARACION - uw >= 8) { left = r.left - SEPARACION - uw; top = alto; }
    else if (r.right + SEPARACION + uw <= vw - 8) { left = r.right + SEPARACION; top = alto; }
    else if (r.top - SEPARACION - uh >= 8) { left = ancho; top = r.top - SEPARACION - uh; }
    else if (r.bottom + SEPARACION + uh <= vh - 8) { left = ancho; top = r.bottom + SEPARACION; }
    else { left = ancho; top = vh - uh - 8; }
  }
  u.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

// Si el elemento vive dentro de una ventana modal abierta, se dibuja dentro de ella.
function useCapa() {
  const [capa, setCapa] = useState<Element | null>(null);
  const actual = useRef<Element | null>(null);
  const revisar = (el: Element | null) => {
    const dialogo = el?.closest("dialog[open]") ?? null;
    if (dialogo !== actual.current) { actual.current = dialogo; setCapa(dialogo); }
  };
  const dibujar = (nodo: ReactNode) => (capa ? createPortal(nodo, capa) : nodo);
  return { capa, revisar, dibujar };
}

/** Globo de Toqui que sigue a un elemento (selector o elemento). Recibe el foco al aparecer. */
export function GloboToqui({ ancla, etiqueta, children, enfocar = true, conAvatar = true }: {
  ancla: string | HTMLElement | null; etiqueta: string; children: ReactNode; enfocar?: boolean; conAvatar?: boolean;
}) {
  const unidad = useRef<HTMLElement>(null);
  const { capa, revisar, dibujar } = useCapa();
  useEffect(() => {
    let cuadro = 0;
    let primera = true;
    const ciclo = () => {
      const el = typeof ancla === "string" ? primeroVisible(ancla) : ancla;
      const r = el?.getBoundingClientRect();
      revisar(el);
      const u = unidad.current;
      if (u) {
        // La primera vez aparece directo en su lugar (sin «volar» desde la esquina).
        if (primera) u.style.transition = "none";
        colocarJunto(r && r.width > 0 ? r : null, u);
        if (primera) { void u.offsetWidth; u.style.transition = ""; primera = false; }
      }
      cuadro = requestAnimationFrame(ciclo);
    };
    cuadro = requestAnimationFrame(ciclo);
    return () => cancelAnimationFrame(cuadro);
  }, [ancla]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (enfocar) unidad.current?.focus({ preventScroll: true }); }, [enfocar, capa]);
  return dibujar(
    <section ref={unidad} tabIndex={-1} className="tour-unidad" aria-label={etiqueta} data-toqui-ui="">
      {conAvatar && <span className="toqui-avatar"><PersonajeToqui /></span>}
      <div className="tour-globo">{children}</div>
    </section>,
  );
}

// Confeti fijo (sin Math.random: es el mismo en cada render). No se dibuja con «reducir movimiento».
const CONFETI = Array.from({ length: 28 }, (_, i) => ({
  "--x": `${(i * 37) % 100}vw`,
  "--d": `${(i % 7) * 0.12}s`,
  "--r": `${(i * 53) % 360}deg`,
  "--c": ["var(--color-marca)", "var(--color-acento)", "var(--aviso)", "var(--color-azul-cielo)"][i % 4],
}) as CSSProperties);

function Confeti() {
  return <div className="tour-confeti" aria-hidden="true">{CONFETI.map((estilo, i) => <span key={i} style={estilo} />)}</div>;
}

type Campo = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function camposDe(el: Element): Campo[] {
  const lista = el.matches("input, select, textarea") ? [el] : [...el.querySelectorAll("input, select, textarea")];
  return lista.filter((c): c is Campo => !(c instanceof HTMLInputElement && ["hidden", "file", "submit", "button"].includes(c.type)) && !(c as Campo).disabled);
}

// ¿Ya completó todos los campos del elemento? (solo para los pasos «completar»).
function completo(el: Element) {
  const campos = camposDe(el);
  return campos.length > 0 && campos.every((c) => c.value.trim() !== "" && c.checkValidity());
}

export type AccionesTour = {
  avanzar: () => void;
  salir: () => void;
  /** El elemento del paso apareció (si venía navegando, ya llegó). */
  llego: () => void;
  /** El elemento no apareció a tiempo. */
  perdido: () => void;
  /** Llevar a la persona a una ruta (cuando se fue a otra pantalla a mitad del tutorial). */
  irA: (ruta: string) => void;
  /** Empezar el tutorial de nuevo (cuando el paso está en una pantalla a la que no se puede llevar). */
  reiniciar: () => void;
};

// El tour de UN paso. Quien lo usa le pone key por paso: así cada paso empieza limpio.
export function TourToqui({ tutorial, estado, acciones }: { tutorial: Tutorial; estado: EstadoTour; acciones: AccionesTour }) {
  const ruta = usePathname();
  const situacion = situacionDelPaso(estado, tutorial, ruta);
  const paso: PasoTutorial | undefined = tutorial.pasos[estado.paso];
  const enRuta = situacion === "en-ruta";
  const foco = useRef<HTMLDivElement>(null);
  const bloques = useRef<(HTMLDivElement | null)[]>([]);
  const capa = useCapa();
  const llamadas = useRef(acciones);
  useEffect(() => { llamadas.current = acciones; });
  const [conMovimiento] = useState(() => typeof window !== "undefined" && !sinMovimiento());

  // Resaltado: sigue al elemento en cada cuadro (scroll, cambios de tamaño, ventanas que se abren).
  useEffect(() => {
    if (!enRuta || !paso) return;
    const selector = selectorDelPaso(paso);
    const siguiente = tutorial.pasos[estado.paso + 1];
    const selectorSiguiente = siguiente ? selectorDelPaso(siguiente) : null;
    let cuadro = 0;
    let encontrado = false;
    let vistoEn = performance.now();
    let siguienteDesde: number | null = null;
    const ubicar = (el: HTMLElement | null, x: number, y: number, w: number, h: number) => {
      if (el) Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, h)}px` });
    };
    const ciclo = () => {
      const ahora = performance.now();
      const el = primeroVisible(selector);
      const r = el?.getBoundingClientRect() ?? null;
      capa.revisar(el);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (el) {
        vistoEn = ahora;
        if (!encontrado) {
          encontrado = true;
          el.scrollIntoView({ block: "center", behavior: sinMovimiento() ? "auto" : "smooth" });
          llamadas.current.llego();
        }
      } else if (selector) {
        // Paso opcional: si falta y el siguiente ya se ve, se salta solo.
        const haySiguiente = !!primeroVisible(selectorSiguiente);
        siguienteDesde = haySiguiente ? siguienteDesde ?? ahora : null;
        if (saltarOpcional(paso, false, siguienteDesde, ahora)) { llamadas.current.avanzar(); return; }
        // US-155: si es una tarjeta que la persona ocultó en el Dashboard, se avisa al momento.
        const oculto = selectorOculto(paso.objetivo);
        if (oculto && document.querySelector(oculto)) { llamadas.current.perdido(); return; }
        if (elementoPerdido(vistoEn, ahora, false)) { llamadas.current.perdido(); return; }
      }
      // Sin elemento: todo oscuro (foco de tamaño 0 al centro) y sin poder tocar nada.
      const x = r ? r.left - HOLGURA : vw / 2;
      const y = r ? r.top - HOLGURA : vh / 2;
      const w = r ? r.width + 2 * HOLGURA : 0;
      const h = r ? r.height + 2 * HOLGURA : 0;
      ubicar(foco.current, x, y, w, h);
      const [arriba, abajo, izquierda, derecha] = bloques.current;
      ubicar(arriba, 0, 0, vw, y);
      ubicar(abajo, 0, y + h, vw, vh - y - h);
      ubicar(izquierda, 0, y, x, h);
      ubicar(derecha, x + w, y, vw - x - w, h);
      if (paso.avanza.tipo === "aparece" && primeroVisible(paso.avanza.selector)) { llamadas.current.avanzar(); return; }
      cuadro = requestAnimationFrame(ciclo);
    };
    cuadro = requestAnimationFrame(ciclo);
    return () => cancelAnimationFrame(cuadro);
  }, [enRuta, tutorial.id, estado.paso]); // eslint-disable-line react-hooks/exhaustive-deps

  // Avance por toque o por lo que se escribe dentro del elemento resaltado.
  useEffect(() => {
    if (!enRuta || !paso) return;
    const { avanza } = paso;
    const selector = selectorDelPaso(paso);
    let espera: ReturnType<typeof setTimeout> | undefined;
    const alTocar = (e: MouseEvent) => {
      if (avanza.tipo !== "tocar") return;
      const el = primeroVisible(selector);
      const objetivo = e.target as Element;
      if (!el?.contains(objetivo)) return;
      if (avanza.selector && !objetivo.closest(avanza.selector)) return;
      const boton = objetivo.closest("button");
      if (boton?.type === "submit" && boton.form && !boton.form.noValidate && !boton.form.checkValidity()) return; // falta algo
      espera = setTimeout(() => llamadas.current.avanzar(), 80);
    };
    // Se revisa cuando deja de escribir: la pantalla puede validar después.
    const alEscribir = (e: Event) => {
      if (avanza.tipo !== "completar" && avanza.tipo !== "cambiar") return;
      const el = primeroVisible(selector);
      if (!el?.contains(e.target as Node)) return;
      clearTimeout(espera);
      espera = setTimeout(() => {
        const ahora = primeroVisible(selector);
        if (ahora && (avanza.tipo === "cambiar" || completo(ahora))) llamadas.current.avanzar();
      }, avanza.tipo === "cambiar" ? 400 : 900);
    };
    document.addEventListener("click", alTocar, true);
    document.addEventListener("input", alEscribir, true);
    document.addEventListener("change", alEscribir, true);
    return () => {
      clearTimeout(espera);
      document.removeEventListener("click", alTocar, true);
      document.removeEventListener("input", alEscribir, true);
      document.removeEventListener("change", alEscribir, true);
    };
    // Depende del id del tutorial y del n.º de paso (no del objeto): al guardar, el servidor refresca la
    // página y manda una copia nueva de la guía; si dependiera del objeto, se cancelaría el avance pendiente.
  }, [enRuta, tutorial.id, estado.paso]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape sale en cualquier momento. Al terminar o al avisar que falta algo, se cierra solo.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); llamadas.current.salir(); } };
    document.addEventListener("keydown", tecla, true);
    const espera = estado.fase === "terminado" ? (estado.celebrar ? 9000 : 6000) : estado.fase === "perdido" ? 12000 : 0;
    const fin = espera ? setTimeout(() => llamadas.current.salir(), espera) : undefined;
    return () => { document.removeEventListener("keydown", tecla, true); clearTimeout(fin); };
  }, [estado.fase, estado.celebrar]);

  const total = tutorial.pasos.length;
  const etiqueta = `Tutorial: ${tutorial.nombre}`;
  const salir = <Boton variante="enlace" tamano="propio" onClick={acciones.salir} className="px-0 text-sm text-marca-hover">
    {estado.fase === "paso" ? "Salir del tutorial" : "Cerrar"}
  </Boton>;

  if (estado.fase === "perdido") {
    return (
      <GloboToqui ancla={null} etiqueta={etiqueta}>
        <p role="status" className="text-sm">
          {mensajePerdido(paso, tarjetaOculta(paso?.objetivo))} Puedes pedírmelo otra vez cuando quieras.
        </p>
        <div className="mt-2"><Boton tamano="propio" className={BOTON_CHICO} onClick={acciones.salir}>Entendido</Boton></div>
      </GloboToqui>
    );
  }

  if (estado.fase === "terminado") {
    return (
      <>
        {estado.celebrar && conMovimiento && <Confeti />}
        <GloboToqui ancla={tutorial.anclaFinal ? selectorDe(tutorial.anclaFinal) : null} etiqueta={etiqueta}>
          <div aria-live="polite">
            <p className="font-bold">{tutorial.final} <span aria-hidden="true">🎉</span></p>
            {estado.celebrar && <p className="mt-1 font-bold text-exito-texto">¡Terminaste los primeros pasos!</p>}
          </div>
          <div className="mt-2">{salir}</div>
        </GloboToqui>
      </>
    );
  }

  // Se fue a otra pantalla a mitad del tutorial: se pregunta, sin oscurecer la pantalla.
  if (situacion === "fuera-de-ruta" || situacion === "navegando") {
    const destino = rutaDelPaso(tutorial, estado.paso);
    return (
      <GloboToqui ancla={null} etiqueta={etiqueta} enfocar={situacion === "fuera-de-ruta"}>
        {situacion === "navegando" ? (
          <p aria-live="polite" className="text-sm font-semibold">Un momento, te llevo a la pantalla del tutorial…</p>
        ) : (
          <>
            <p aria-live="polite" className="text-sm font-semibold">Cambiaste de pantalla. ¿Seguimos con «{tutorial.nombre}»?</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {esNavegable(destino)
                ? <Boton tamano="propio" className={BOTON_CHICO} onClick={() => acciones.irA(destino)}>Sí, seguir</Boton>
                : <Boton tamano="propio" className={BOTON_CHICO} onClick={acciones.reiniciar}>Empezar de nuevo</Boton>}
              {salir}
            </div>
          </>
        )}
      </GloboToqui>
    );
  }

  const conSiguiente = paso?.avanza.tipo === "siguiente";
  return (
    <>
      {capa.dibujar(
        <div className="tour-toqui">
          {[0, 1, 2, 3].map((i) => <div key={i} ref={(el) => { bloques.current[i] = el; }} className="tour-bloqueo" aria-hidden="true" />)}
          <div ref={foco} className="tour-foco" aria-hidden="true" />
        </div>,
      )}
      <GloboToqui ancla={paso ? selectorDelPaso(paso) : null} etiqueta={etiqueta}>
        <div aria-live="polite">
          <p className="text-xs font-bold uppercase tracking-wide text-marca-hover">Paso {estado.paso + 1} de {total}</p>
          <p className="mt-0.5 text-sm">{paso?.texto}</p>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          {conSiguiente && (
            <Boton tamano="propio" className={BOTON_CHICO} onClick={acciones.avanzar}>
              {estado.paso + 1 === total ? "Terminar" : "Siguiente"}
            </Boton>
          )}
          {salir}
        </div>
      </GloboToqui>
    </>
  );
}
