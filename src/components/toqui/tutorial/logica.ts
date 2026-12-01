// US-154: lógica pura del motor de tutoriales (sin React ni navegador): se prueba sola.
// La pantalla (tour.tsx) solo dibuja lo que estas funciones deciden.
import type { PasoTutorial, PrimerPaso, Tutorial } from "./tipos";

// ── Texto ───────────────────────────────────────────────────────────────────────────────

/** Minúsculas, sin tildes ni signos: «¿Cómo creo una MESA?» → «como creo una mesa». */
export const normalizar = (texto: string) =>
  texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

// ── Elegir un tutorial (sin IA) ─────────────────────────────────────────────────────────

/** Tutorial que coincide por palabras clave. Gana el grupo con más palabras (el más específico). */
export function buscarPorClaves(pregunta: string, tutoriales: readonly Tutorial[]): Tutorial | undefined {
  const palabras = new Set(normalizar(pregunta).split(" "));
  let mejor: { tutorial: Tutorial; puntos: number } | undefined;
  for (const tutorial of tutoriales) {
    if (tutorial.oculto) continue;
    for (const grupo of tutorial.claves) {
      if (grupo.length > 0 && grupo.every((p) => palabras.has(p)) && (!mejor || grupo.length > mejor.puntos)) {
        mejor = { tutorial, puntos: grupo.length };
      }
    }
  }
  return mejor?.tutorial;
}

/** «¿Qué tutoriales tienes?», «¿qué me puedes enseñar?»… */
export function pideListaDeTutoriales(pregunta: string): boolean {
  const texto = normalizar(pregunta);
  return /\btutoriales?\b/.test(texto) || texto.includes("que me puedes ensenar") || texto.includes("que sabes hacer");
}

export const NINGUNO = "ninguno";

/** Tutoriales que se pueden elegir (sin los ocultos). */
export const elegibles = (tutoriales: readonly Tutorial[]) => tutoriales.filter((t) => !t.oculto);

/**
 * Esquema de la salida estructurada para Claude: SOLO un id de la lista fija o «ninguno».
 * Reglas de la API: additionalProperties false y todos los campos en required.
 */
export function esquemaEleccion(tutoriales: readonly Tutorial[]): Record<string, unknown> {
  return {
    type: "object",
    properties: { tutorial: { type: "string", enum: [...elegibles(tutoriales).map((t) => t.id), NINGUNO] } },
    required: ["tutorial"],
    additionalProperties: false,
  };
}

/** Lee lo que respondió Claude. Cualquier cosa que no sea un id de la lista (inventado, roto) = «ninguno». */
export function leerEleccion(texto: string, tutoriales: readonly Tutorial[]): string {
  try {
    const valor: unknown = JSON.parse(texto);
    const id = typeof valor === "object" && valor !== null ? (valor as { tutorial?: unknown }).tutorial : undefined;
    return typeof id === "string" && elegibles(tutoriales).some((t) => t.id === id) ? id : NINGUNO;
  } catch {
    return NINGUNO;
  }
}

/** Lista para «¿Qué tutoriales tienes?», agrupada por pantalla en el orden en que aparecen. */
export function agruparPorPantalla(tutoriales: readonly Tutorial[]): { grupo: string; tutoriales: Tutorial[] }[] {
  const grupos = new Map<string, Tutorial[]>();
  for (const t of elegibles(tutoriales)) grupos.set(t.grupo, [...(grupos.get(t.grupo) ?? []), t]);
  return [...grupos].map(([grupo, lista]) => ({ grupo, tutoriales: lista }));
}

// ── Rutas ───────────────────────────────────────────────────────────────────────────────

/** Solo la ruta: «/admin/mesas?vista=mostrador» → «/admin/mesas». */
export const soloRuta = (href: string) => href.split(/[?#]/)[0] || "/";

/** ¿La ruta actual es la del paso? Las partes [entre corchetes] aceptan cualquier valor. */
export function rutaCoincide(ruta: string, patron: string): boolean {
  const a = soloRuta(ruta).split("/").filter(Boolean);
  const b = soloRuta(patron).split("/").filter(Boolean);
  return a.length === b.length && b.every((parte, i) => /^\[.+\]$/.test(parte) ? a[i] !== "" : parte === a[i]);
}

/** Se puede llevar a la persona ahí (no tiene partes variables). */
export const esNavegable = (patron: string) => !patron.includes("[");

export const rutaDelPaso = (tutorial: Tutorial, paso: number) => tutorial.pasos[paso]?.ruta ?? soloRuta(tutorial.ruta);

export const selectorDe = (objetivo: string) => `[data-tour="${objetivo}"]`;
export const selectorDelPaso = (paso: PasoTutorial) => (paso.objetivo ? selectorDe(paso.objetivo) : null);

// ── Estado del tour ─────────────────────────────────────────────────────────────────────

/**
 * paso: mostrando un paso. perdido: el elemento no apareció (avisa y se cierra).
 * terminado: mensaje final. `navegando`: se pidió ir a otra ruta y aún no llega.
 */
export type EstadoTour = {
  id: string;
  paso: number;
  fase: "paso" | "perdido" | "terminado";
  navegando: boolean;
  celebrar?: boolean;
};

/** Resultado de una decisión: el estado nuevo y, si hace falta, a dónde llevar a la persona. */
export type Decision = { estado: EstadoTour; navegarA: string | null };

/** Empieza un tutorial: si la persona no está en la pantalla inicial (con su «?…»), la lleva. */
export function iniciarTour(tutorial: Tutorial, actual: { ruta: string; busqueda?: string }): Decision {
  const busqueda = actual.busqueda ? (actual.busqueda.startsWith("?") ? actual.busqueda : `?${actual.busqueda}`) : "";
  const enInicio = `${actual.ruta}${busqueda}` === tutorial.ruta;
  return { estado: { id: tutorial.id, paso: 0, fase: "paso", navegando: !enInicio }, navegarA: enInicio ? null : tutorial.ruta };
}

/** Pasa al paso siguiente (llevando a su ruta si cambia) o termina. */
export function avanzarTour(estado: EstadoTour, tutorial: Tutorial, rutaActual: string): Decision {
  if (estado.fase !== "paso") return { estado, navegarA: null };
  const siguiente = estado.paso + 1;
  if (siguiente >= tutorial.pasos.length) return { estado: { ...estado, fase: "terminado", navegando: false }, navegarA: null };
  const destino = rutaDelPaso(tutorial, siguiente);
  const navegar = !rutaCoincide(rutaActual, destino) && esNavegable(destino);
  return { estado: { ...estado, paso: siguiente, navegando: navegar }, navegarA: navegar ? destino : null };
}

/** El elemento del paso apareció: si estaba navegando, ya llegó. */
export const llegoAlPaso = (estado: EstadoTour): EstadoTour => (estado.navegando ? { ...estado, navegando: false } : estado);

/** El elemento no apareció a tiempo: avisa (y la pantalla cierra el tutorial). */
export const marcarPerdido = (estado: EstadoTour): EstadoTour => (estado.fase === "paso" ? { ...estado, fase: "perdido" } : estado);

/** Escape sale siempre (devuelve null = sin tutorial). Otras teclas no hacen nada. */
export const teclaEnTour = (estado: EstadoTour | null, tecla: string): EstadoTour | null => (tecla === "Escape" ? null : estado);

export type Situacion = "navegando" | "en-ruta" | "fuera-de-ruta" | "fin";

/** Qué hacer con la ruta actual: esperar, mostrar el paso o avisar que se fue a otra pantalla. */
export function situacionDelPaso(estado: EstadoTour, tutorial: Tutorial, rutaActual: string): Situacion {
  if (estado.fase !== "paso") return "fin";
  const destino = rutaDelPaso(tutorial, estado.paso);
  if (rutaCoincide(rutaActual, destino)) return "en-ruta";
  return estado.navegando ? "navegando" : "fuera-de-ruta";
}

/** Tiempo para encontrar el elemento antes de avisar que falta (la pantalla puede estar cargando). */
export const ESPERA_ELEMENTO_MS = 6000;
/** Un paso opcional se salta si falta su elemento y el del paso siguiente ya se ve hace este tiempo. */
export const ESPERA_OPCIONAL_MS = 1200;

/** ¿Saltar este paso opcional? Solo si su elemento no está y el siguiente ya se ve (la pantalla cargó). */
export function saltarOpcional(paso: PasoTutorial, hayElemento: boolean, siguienteVisibleDesdeMs: number | null, ahora: number): boolean {
  return !!paso.opcional && !hayElemento && siguienteVisibleDesdeMs !== null && ahora - siguienteVisibleDesdeMs >= ESPERA_OPCIONAL_MS;
}

/** ¿Avisar que el elemento falta? */
export const elementoPerdido = (desdeMs: number, ahora: number, hayElemento: boolean) =>
  !hayElemento && ahora - desdeMs >= ESPERA_ELEMENTO_MS;

// ── Primeros pasos ──────────────────────────────────────────────────────────────────────

export function progresoPrimerosPasos(lista: readonly PrimerPaso[], hechos: readonly string[]) {
  const total = lista.length;
  const cuantos = lista.filter((p) => hechos.includes(p.tutorial)).length;
  return { hechos: cuantos, total, porcentaje: total ? Math.round((cuantos / total) * 100) : 0, completo: total > 0 && cuantos === total };
}

/** Al terminar un tutorial de la lista se marca. `celebrar` = con este se completó todo. */
export function marcarHecho(lista: readonly PrimerPaso[], hechos: readonly string[], id: string) {
  if (!lista.some((p) => p.tutorial === id) || hechos.includes(id)) return { hechos: [...hechos], celebrar: false };
  const nuevos = [...hechos, id];
  return { hechos: nuevos, celebrar: lista.every((p) => nuevos.includes(p.tutorial)) };
}

/** Lista guardada como JSON. Si está rota o no es una lista de textos, se toma vacía. */
export function leerLista(valor: string | null): string[] {
  if (!valor) return [];
  try {
    const lista: unknown = JSON.parse(valor);
    return Array.isArray(lista) ? lista.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// ── US-155: tarjetas ocultas del Dashboard ─────────────────────────────────────────────

export const AVISO_TARJETA_OCULTA = "Esta tarjeta está oculta: actívala en ⚙ Personalizar.";
export const AVISO_NO_ENCONTRADO = "No encuentro este elemento en la pantalla, así que cierro el tutorial.";

/** La pantalla deja una marca invisible por cada tarjeta oculta (data-tour-oculto="…"). */
export const selectorOculto = (objetivo: string | undefined): string | null => (objetivo ? `[data-tour-oculto="${objetivo}"]` : null);

/** Qué dice Toqui si no encuentra el elemento: el texto del paso, el aviso de tarjeta oculta o el general. */
export function mensajePerdido(paso: Pick<PasoTutorial, "siFalta"> | undefined, tarjetaOculta: boolean): string {
  return paso?.siFalta ?? (tarjetaOculta ? AVISO_TARJETA_OCULTA : AVISO_NO_ENCONTRADO);
}
