"use client";

// US-151: Toqui, el asistente animado de AlToque, listo para cualquier rol (admin, cliente,
// mesero, cocina, caja). Se arrastra, saluda y abre un chat. NO llama a Claude por sí solo:
// recibe `responder`, una acción de servidor de cada HU que usa preguntarAClaude.
import { useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { EVENTO_ABRIR_TOQUI } from "./abrir";
import { usePathname, useRouter } from "next/navigation";
import { Boton } from "@/components/ui";
import { PersonajeToqui } from "./personaje";
import { useCerrarDialogoAlOcultar } from "../../lib/cerrar-dialogo-al-ocultar";
import { MensajeFormateado } from "./formato";
import { historialParaIA, type Linea, type MensajeToqui, type RespuestaToqui } from "./historial";
import { ListaTutoriales, OfertaTutorial, useGuia, VistaPrimerosPasos } from "./tutorial/guia";
import { buscarPorClaves, pideListaDeTutoriales } from "./tutorial/logica";
import { guardarValor, useValorGuardado } from "./tutorial/almacen";
import { leerPlegado, seccionAbierta, type Plegado, type SeccionPlegable } from "./plegado";
import type { ConfigGuia } from "./tutorial/tipos";
import "./toqui.css";

export type ToquiProps = {
  /** Acción de servidor de la HU: recibe la conversación (el último mensaje es del usuario). */
  responder: (mensajes: MensajeToqui[]) => Promise<RespuestaToqui>;
  /** Primer mensaje del chat y texto del globo al tocarlo. */
  saludo?: string;
  /** Preguntas de un toque, propias de cada rol. */
  sugerencias?: string[];
  /** Línea bajo el nombre, en el chat. */
  descripcion?: string;
  /** Dónde se guarda la posición (una por rol, para que no se pisen). */
  clavePosicion?: string;
  nombre?: string;
  /**
   * US-154 (opcional): tutoriales paso a paso, bienvenida, «Primeros pasos» y lupa «¿Qué es esto?».
   * Son datos escritos en código; ver «Cómo agregar un tutorial» en docs/ia/README.md.
   */
  guia?: ConfigGuia;
  /**
   * US-152 (opcional): las guías de arriba y las preguntas sugeridas de abajo se pliegan, para que la
   * conversación ocupe el panel. Desplegadas mientras no haya preguntas; plegadas desde la primera.
   * La elección de la persona se guarda en el navegador con esta clave. Sin esto, se ve como siempre.
   */
  plegable?: { clave: string };
  /**
   * US-155 (opcional): aplica una propuesta de Toqui (por ejemplo, las tarjetas del Dashboard). Si la
   * respuesta trae `propuesta`, Toqui muestra «Aplicar» y «Cancelar»; nada cambia hasta «Aplicar».
   * `rutaPropuesta`: adónde ir después de aplicar si la persona está en otra pantalla.
   */
  alAplicarPropuesta?: (tarjetas: string[]) => Promise<{ ok: boolean; mensaje: string }>;
  rutaPropuesta?: string;
};

const CHIP_TUTORIALES = "¿Qué tutoriales tienes?";

const MARGEN = 8;
const UMBRAL_ARRASTRE = 5; // px: más que esto es arrastre, no toque
const MAX_CARACTERES_PREGUNTA = 500;
const MENSAJE_FALLA = "IA no disponible por ahora";

const ofrecer = (nombre: string) => `Tengo un tutorial para eso: «${nombre}». ¿Te guío en la pantalla o solo te explico los pasos?`;

/** US-154: respuesta sin IA (lista de tutoriales o tutorial por palabras clave). null = preguntar al servidor. */
function respuestaLocal(pregunta: string, guia: ConfigGuia): Linea | null {
  if (pideListaDeTutoriales(pregunta)) {
    return { de: "asistente", texto: "Estos son mis tutoriales. Elige uno y te guío paso a paso:", lista: true, local: true };
  }
  const tutorial = buscarPorClaves(pregunta, guia.tutoriales);
  return tutorial ? { de: "asistente", texto: ofrecer(tutorial.nombre), tutorial: tutorial.id, local: true } : null;
}

function Puntos() {
  return <span className="toqui-puntos" aria-hidden="true"><span /><span /><span /></span>;
}

export function Toqui({
  responder,
  saludo = "¡Hola! Soy Toqui. ¿En qué te ayudo?",
  sugerencias = [],
  descripcion = "Asistente de AlToque",
  clavePosicion = "altoque:toqui-posicion",
  nombre = "Toqui",
  guia: configGuia,
  plegable,
  alAplicarPropuesta,
  rutaPropuesta,
}: ToquiProps) {
  const router = useRouter();
  const ruta = usePathname();
  const envoltura = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  useCerrarDialogoAlOcultar(dialogo); // US-127: no dejar la página nueva inerte al navegar
  const fin = useRef<HTMLDivElement>(null);
  const gesto = useRef<{ x: number; y: number; izq: number; arr: number; movido: boolean } | null>(null);
  // true si el puntero ya manejó el gesto: el «click» que sigue se ignora (algunos
  // celulares lo omiten tras un arrastre rápido, así que el toque no depende de él).
  const manejadoPorPuntero = useRef(false);
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [saludando, setSaludando] = useState<"izquierda" | "derecha" | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [posicionChat, setPosicionChat] = useState<CSSProperties | null>(null);
  const [pensando, setPensando] = useState(false);
  // El saludo se muestra en el chat, pero no se manda a la IA (la conversación empieza por el usuario).
  const [lineas, setLineas] = useState<Linea[]>([{ de: "asistente", texto: saludo }]);
  const [texto, setTexto] = useState("");
  const [vista, setVista] = useState<"chat" | "primeros-pasos">("chat");
  const idTitulo = useId();
  const idCampo = useId();
  const idGuias = useId();
  const idSugerencias = useId();
  // US-152: plegado opcional. Prioridad: lo que pasó en esta visita (tocar una pregunta la pliega) >
  // la elección guardada > automático (abierta hasta la primera pregunta).
  const guardado = useValorGuardado(plegable?.clave ?? "altoque:toqui-sin-plegado");
  const eleccion = useMemo<Plegado>(() => leerPlegado(guardado), [guardado]);
  const [enVisita, setEnVisita] = useState<Plegado>({});
  const hayPreguntas = lineas.some((l) => l.de === "usuario");
  const abierta = (seccion: SeccionPlegable) => !plegable || seccionAbierta(seccion, { enVisita, eleccion, hayPreguntas });
  function alternar(seccion: SeccionPlegable) {
    if (!plegable) return;
    const nueva = !abierta(seccion);
    setEnVisita((v) => ({ ...v, [seccion]: undefined }));
    guardarValor(plegable.clave, JSON.stringify({ ...eleccion, [seccion]: nueva })); // try/catch adentro
  }
  const guia = useGuia(configGuia, {
    chatAbierto: abierto,
    cerrarChat: () => { dialogo.current?.close(); setAbierto(false); },
    devolverFoco: () => boton.current?.focus({ preventScroll: true }),
    nombre,
  });

  useEffect(() => () => clearTimeout(temporizador.current), []);

  // ---------- Arrastre ----------
  // Coloca a Toqui sin salirse de la pantalla (estilo directo, sin estado de React).
  const colocar = useCallback((x: number, y: number) => {
    const el = envoltura.current;
    if (!el) return;
    const lim = (v: number, max: number) => Math.min(Math.max(v, MARGEN), Math.max(MARGEN, max));
    Object.assign(el.style, {
      left: `${lim(x, window.innerWidth - el.offsetWidth - MARGEN)}px`,
      top: `${lim(y, window.innerHeight - el.offsetHeight - MARGEN)}px`,
      right: "auto",
      bottom: "auto",
    });
    el.dataset.movido = "true"; // ya no se asoma desde el borde (celular)
  }, []);

  // Al cargar vuelve a la última posición guardada; si no se puede leer, se queda en la esquina.
  useEffect(() => {
    try {
      const guardado = JSON.parse(localStorage.getItem(clavePosicion) ?? "null");
      if (guardado && Number.isFinite(guardado.x) && Number.isFinite(guardado.y)) colocar(guardado.x, guardado.y);
    } catch { /* sin almacenamiento: esquina por defecto */ }
    const reajustar = () => {
      const el = envoltura.current;
      if (el?.style.left) colocar(el.offsetLeft, el.offsetTop);
    };
    window.addEventListener("resize", reajustar);
    return () => window.removeEventListener("resize", reajustar);
  }, [colocar, clavePosicion]);

  // ---------- Chat ----------
  useEffect(() => {
    const el = dialogo.current;
    if (!el) return;
    if (abierto && !el.open) el.showModal();
    if (!abierto && el.open) el.close();
  }, [abierto]);
  const guiasAbiertas = abierta("guias");
  const sugerenciasAbiertas = abierta("sugerencias");
  // Siempre se ve el último mensaje (también cuando se pliega o despliega una fila).
  useEffect(() => { fin.current?.scrollIntoView({ block: "end" }); }, [lineas.length, pensando, abierto, vista, guiasAbiertas, sugerenciasAbiertas]);

  function abrirChat() {
    setVista("chat");
    const r = envoltura.current?.getBoundingClientRect();
    const ancho = 368;
    const alto = Math.min(560, window.innerHeight - 2 * MARGEN);
    if (!r || window.innerWidth < 640) {
      setPosicionChat(null); // celular: casi pantalla completa (CSS)
    } else {
      const izquierda = r.left - ancho - 12 >= MARGEN ? r.left - ancho - 12 : Math.min(r.right + 12, window.innerWidth - ancho - MARGEN);
      const arriba = Math.min(Math.max(r.bottom - alto, MARGEN), window.innerHeight - alto - MARGEN);
      setPosicionChat({ left: izquierda, top: arriba, width: ancho, height: alto });
    }
    setSaludando(null);
    setAbierto(true);
  }

  // US-155: otro botón de la pantalla puede pedir abrir el chat (evento del navegador).
  const alPedirAbrir = useEffectEvent(() => { if (!abierto) abrirChat(); });
  useEffect(() => {
    const escuchar = () => alPedirAbrir();
    window.addEventListener(EVENTO_ABRIR_TOQUI, escuchar);
    return () => window.removeEventListener(EVENTO_ABRIR_TOQUI, escuchar);
  }, []);

  // Al tocarlo saluda y luego abre el chat. Con «reducir movimiento» abre directo.
  function tocar() {
    if (saludando) return;
    if (guia.modoAyuda) { guia.alternarModoAyuda(); return; } // tocarlo sale de la lupa
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { abrirChat(); return; }
    const r = envoltura.current?.getBoundingClientRect();
    setSaludando(r && r.left + r.width / 2 < window.innerWidth / 2 ? "izquierda" : "derecha");
    temporizador.current = setTimeout(abrirChat, 1200);
  }

  function cerrar() {
    setAbierto(false);
    boton.current?.focus({ preventScroll: true });
  }

  async function preguntar(pregunta: string) {
    const limpia = pregunta.trim().slice(0, MAX_CARACTERES_PREGUNTA);
    if (!limpia || pensando) return;
    setVista("chat");
    // US-154: la lista y los tutoriales que coinciden por palabras clave se responden aquí, sin IA.
    if (configGuia) {
      const local = respuestaLocal(limpia, configGuia);
      if (local) { setLineas((actuales) => [...actuales, { de: "usuario", texto: limpia, local: true }, local]); return; }
    }
    const nuevas: Linea[] = [...lineas, { de: "usuario", texto: limpia }];
    setLineas(nuevas);
    setPensando(true);
    let linea: Linea;
    try {
      const r = await responder(historialParaIA(nuevas));
      // Solo se ofrece «Guíame» si el id que eligió la IA existe en la lista de este panel.
      const elegido = r.ok && r.tutorial ? guia.tutorialPorId(r.tutorial) : undefined;
      linea = !r.ok ? { de: "aviso", texto: r.motivo }
        : elegido ? { de: "asistente", texto: ofrecer(elegido.nombre), tutorial: elegido.id }
        : r.propuesta && alAplicarPropuesta ? { de: "asistente", texto: r.texto, propuesta: r.propuesta }
        : { de: "asistente", texto: r.texto };
    } catch {
      linea = { de: "aviso", texto: MENSAJE_FALLA }; // sin internet o el servidor no respondió
    }
    setLineas((actuales) => [...actuales, linea]);
    setPensando(false);
  }

  // US-155: «Aplicar» guarda la propuesta (igual que el panel ⚙ Personalizar); «Cancelar» no cambia nada.
  const [aplicando, setAplicando] = useState(false);
  async function resolverPropuesta(indice: number, aplicar: boolean) {
    const linea = lineas[indice];
    if (!linea?.propuesta || linea.resuelta || aplicando) return;
    if (!aplicar) {
      setLineas((actuales) => [...actuales.map((l, i) => (i === indice ? { ...l, resuelta: "cancelada" as const } : l)),
        { de: "asistente", texto: "Listo, no cambié nada.", local: true }]);
      return;
    }
    setAplicando(true);
    let r: { ok: boolean; mensaje: string };
    try {
      r = alAplicarPropuesta ? await alAplicarPropuesta(linea.propuesta.tarjetas) : { ok: false, mensaje: MENSAJE_FALLA };
    } catch {
      r = { ok: false, mensaje: MENSAJE_FALLA };
    }
    setAplicando(false);
    setLineas((actuales) => [
      ...actuales.map((l, i) => (i === indice && r.ok ? { ...l, resuelta: "aplicada" as const } : l)),
      r.ok ? { de: "asistente", texto: "¡Listo! Tu Dashboard ya cambió.", local: true } : { de: "aviso", texto: r.mensaje },
    ]);
    if (r.ok && rutaPropuesta && ruta !== rutaPropuesta) router.push(rutaPropuesta);
  }

  // «Solo explícame»: los pasos escritos en código, nunca generados por la IA.
  function explicar(id: string) {
    const tutorial = guia.tutorialPorId(id);
    if (!tutorial) return;
    setLineas((actuales) => [...actuales,
      { de: "usuario", texto: "Solo explícame", local: true },
      { de: "asistente", texto: `Para «${tutorial.nombre}»:`, pasos: guia.pasosDe(id), local: true },
    ]);
  }

  // US-152: al tocar una pregunta sugerida se envía y la fila se pliega sola (solo en esta visita).
  function preguntarSugerida(pregunta: string) {
    if (plegable) setEnVisita((v) => ({ ...v, sugerencias: false }));
    void preguntar(pregunta);
  }

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const pregunta = texto;
    setTexto("");
    void preguntar(pregunta);
  }

  return (
    <>
      <div ref={envoltura} className="toqui-flotante" data-pensando={pensando} data-saludando={!!saludando || guia.burbuja}
        data-oculto={guia.tourActivo} data-toqui-ui=""
        onKeyDown={(e) => {
          // Escape cancela el saludo antes de que se abra el chat.
          if (e.key === "Escape" && saludando) { clearTimeout(temporizador.current); setSaludando(null); }
        }}>
        {saludando && <p role="status" className="toqui-globo" data-lado={saludando}>{saludo}</p>}
        <button
          ref={boton}
          type="button"
          className="toqui-boton"
          aria-label={`Abrir el chat con ${nombre}, tu asistente. También puedes arrastrarlo.`}
          aria-haspopup="dialog"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const r = envoltura.current!.getBoundingClientRect();
            gesto.current = { x: e.clientX, y: e.clientY, izq: r.left, arr: r.top, movido: false };
            manejadoPorPuntero.current = false;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const g = gesto.current;
            if (!g) return;
            const dx = e.clientX - g.x;
            const dy = e.clientY - g.y;
            if (!g.movido && Math.hypot(dx, dy) <= UMBRAL_ARRASTRE) return;
            g.movido = true;
            envoltura.current!.dataset.arrastrando = "true";
            colocar(g.izq + dx, g.arr + dy);
          }}
          onPointerUp={() => {
            const g = gesto.current;
            if (!g) return;
            manejadoPorPuntero.current = true;
            if (!g.movido) { tocar(); return; } // 5 px o menos: es un toque
            const el = envoltura.current!;
            try { localStorage.setItem(clavePosicion, JSON.stringify({ x: el.offsetLeft, y: el.offsetTop })); } catch { /* no se guarda */ }
          }}
          onLostPointerCapture={() => {
            gesto.current = null;
            delete envoltura.current?.dataset.arrastrando;
          }}
          onKeyDown={() => { manejadoPorPuntero.current = false; }}
          onClick={() => {
            // Teclado (Enter o Espacio) y lectores de pantalla llegan solo por aquí.
            if (manejadoPorPuntero.current) { manejadoPorPuntero.current = false; return; }
            tocar();
          }}
        >
          <PersonajeToqui />
        </button>
      </div>

      {/* Escape cierra el diálogo (nativo) y el foco vuelve a Toqui. */}
      <dialog
        ref={dialogo}
        className="toqui-chat"
        aria-labelledby={idTitulo}
        data-celular={posicionChat === null}
        style={posicionChat ?? undefined}
        onClose={cerrar}
        onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}
      >
        <header className="flex items-center gap-2 border-b border-borde px-3 py-2">
          <span className="toqui-avatar"><PersonajeToqui /></span>
          <div className="min-w-0 flex-1">
            <h2 id={idTitulo} className="font-bold leading-tight">{nombre}</h2>
            <p className="text-xs text-texto-suave">{descripcion}</p>
          </div>
          {guia.activa && guia.config?.ayudas && (
            <Boton variante="transparente" tamano="icono" onClick={guia.alternarModoAyuda} aria-pressed={guia.modoAyuda}
              aria-label="Modo ¿Qué es esto?: toca algo de la pantalla y te explico qué es" title="¿Qué es esto?" className="text-xl">
              <span aria-hidden="true">🔍</span>
            </Boton>
          )}
          <Boton variante="transparente" tamano="icono" onClick={cerrar} aria-label={`Cerrar el chat con ${nombre}`} className="text-xl text-texto">
            <span aria-hidden="true">✕</span>
          </Boton>
        </header>
        {guia.activa && (guia.primerosPasos.lista.length > 0 || guia.config?.bienvenida) && (
          <div className="border-b border-borde px-3 py-2">
          {plegable && (
            <button type="button" className="toqui-plegar" aria-expanded={guiasAbiertas} aria-controls={idGuias} onClick={() => alternar("guias")}>
              <span aria-hidden="true">📋</span> Guías
              {guia.primerosPasos.lista.length > 0 && <span className="font-normal text-texto-suave">· {guia.primerosPasos.progreso.hechos}/{guia.primerosPasos.progreso.total}</span>}
              <span aria-hidden="true" className="toqui-flecha">▾</span>
            </button>
          )}
          <div id={idGuias} hidden={!guiasAbiertas} className={`flex flex-wrap gap-1.5 ${plegable ? "pt-1.5" : ""}`}>
            {guia.primerosPasos.lista.length > 0 && (
              <button type="button" className="toqui-chip" aria-pressed={vista === "primeros-pasos"}
                onClick={() => setVista(vista === "primeros-pasos" ? "chat" : "primeros-pasos")}>
                <span aria-hidden="true">📋</span> Primeros pasos · {guia.primerosPasos.progreso.hechos}/{guia.primerosPasos.progreso.total}
              </button>
            )}
            {guia.config?.bienvenida && (
              <button type="button" className="toqui-chip" onClick={guia.verBienvenida}>
                <span aria-hidden="true">👋</span> Ver la bienvenida otra vez
              </button>
            )}
          </div>
          </div>
        )}
        {vista === "primeros-pasos" ? <VistaPrimerosPasos guia={guia} idTitulo={`${idTitulo}-pp`} /> : (
        <div className="toqui-mensajes" aria-live="polite">
          {lineas.map((l, i) => (
            <div key={i} className="toqui-fila" data-de={l.de}>
              {l.de !== "usuario" && <span className="toqui-avatar toqui-avatar-chico"><PersonajeToqui /></span>}
              {l.de === "asistente" ? (
                // Respuesta de Toqui: negritas y viñetas (elementos de React, sin HTML crudo).
                <div className="toqui-burbuja toqui-formateado">
                  <span className="sr-only">{`${nombre}: `}</span><MensajeFormateado texto={l.texto} />
                  {l.pasos && <ol className="mt-1 list-decimal space-y-1 pl-5">{l.pasos.map((p) => <li key={p}>{p}</li>)}</ol>}
                  {l.tutorial && <OfertaTutorial id={l.tutorial} guia={guia} deshabilitado={pensando} alExplicar={explicar} />}
                  {l.lista && <ListaTutoriales guia={guia} />}
                  {l.propuesta && (
                    l.resuelta ? (
                      <p className="mt-1 text-xs font-semibold text-texto-suave">{l.resuelta === "aplicada" ? "Aplicada" : "Cancelada"}</p>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-2" data-tour="propuesta-tablero">
                        <Boton type="button" tamano="propio" esquina="sm" className="px-3 py-1.5 text-sm" cargando={aplicando}
                          disabled={aplicando} onClick={() => void resolverPropuesta(i, true)}>Aplicar</Boton>
                        <Boton type="button" variante="secundario" tamano="propio" esquina="sm" className="px-3 py-1.5 text-sm"
                          disabled={aplicando} onClick={() => void resolverPropuesta(i, false)}>Cancelar</Boton>
                      </div>
                    )
                  )}
                </div>
              ) : (
                <p className="toqui-burbuja">
                  <span className="sr-only">{l.de === "usuario" ? "Tú: " : `${nombre}: `}</span>{l.texto}
                </p>
              )}
            </div>
          ))}
          {pensando && (
            <div className="toqui-fila" data-de="asistente">
              <span className="toqui-avatar toqui-avatar-chico"><PersonajeToqui /></span>
              <p className="toqui-burbuja"><Puntos /><span className="sr-only">{nombre} está escribiendo…</span></p>
            </div>
          )}
          <div ref={fin} />
        </div>
        )}
        {vista === "chat" && <footer className="grid gap-2 border-t border-borde p-3">
          {(sugerencias.length > 0 || guia.activa) && plegable && (
            <button type="button" className="toqui-plegar" aria-expanded={sugerenciasAbiertas} aria-controls={idSugerencias}
              onClick={() => alternar("sugerencias")}>
              <span aria-hidden="true">💡</span> Preguntas sugeridas <span aria-hidden="true" className="toqui-flecha">▾</span>
            </button>
          )}
          {(sugerencias.length > 0 || guia.activa) && (
            <div id={idSugerencias} hidden={!sugerenciasAbiertas} role="group" aria-label="Preguntas sugeridas" className="toqui-sugerencias flex flex-wrap gap-1.5">
              {sugerencias.map((s) => (
                <button key={s} type="button" className="toqui-chip" disabled={pensando} onClick={() => preguntarSugerida(s)}>{s}</button>
              ))}
              {guia.activa && (
                <button type="button" className="toqui-chip" disabled={pensando} onClick={() => preguntarSugerida(CHIP_TUTORIALES)}>
                  <span aria-hidden="true">📚</span> {CHIP_TUTORIALES}
                </button>
              )}
            </div>
          )}
          <form onSubmit={enviar} className="flex items-end gap-2">
            <label htmlFor={idCampo} className="sr-only">Escribe tu pregunta para {nombre}</label>
            <input id={idCampo} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe tu pregunta…"
              autoComplete="off" maxLength={MAX_CARACTERES_PREGUNTA} className="min-w-0 flex-1" />
            <Boton type="submit" disabled={!texto.trim() || pensando}>Enviar</Boton>
          </form>
        </footer>}
      </dialog>
      {guia.capa}
    </>
  );
}
