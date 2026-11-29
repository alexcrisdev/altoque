// US-154: tipos del motor de tutoriales de Toqui. El motor NO sabe de qué panel es: cada panel
// (admin, cliente, mesero…) le pasa su lista de tutoriales escrita en código.

/**
 * Cómo avanza un paso:
 * - tocar: al tocar el elemento resaltado (si es el botón que envía un formulario, solo si está completo).
 *   Con `selector`, al tocar ESE elemento dentro del resaltado.
 * - completar: cuando todos los campos del elemento tienen un valor válido.
 * - cambiar: cuando la persona cambia cualquier valor dentro del elemento.
 * - aparece: cuando se ve el elemento de `selector` (por ejemplo, una ficha que se abre).
 * - siguiente: con el botón «Siguiente» del globo de Toqui.
 */
export type Avance =
  | { tipo: "tocar"; selector?: string }
  | { tipo: "completar" }
  | { tipo: "cambiar" }
  | { tipo: "aparece"; selector: string }
  | { tipo: "siguiente" };

export type PasoTutorial = {
  /** Valor del atributo data-tour="…" del elemento que se resalta. Sin él, el globo va al centro. */
  objetivo?: string;
  /** Lo que Toqui dice en este paso (también es la lista de «Solo explícame»). */
  texto: string;
  avanza: Avance;
  /**
   * Pantalla donde vive el paso (solo la ruta, sin «?…»). Puede tener partes variables como
   * "/admin/cuentas/[tipo]/[id]". Si no se pone, es la ruta inicial del tutorial.
   */
  ruta?: string;
  /** Si el elemento no está y el del paso siguiente sí, el paso se salta solo (botón que a veces no aparece). */
  opcional?: true;
  /** Qué decir si el elemento no aparece (por ejemplo, «Ahora no hay ningún Yape por verificar»). */
  siFalta?: string;
};

export type Tutorial = {
  id: string;
  /** Nombre que se ve en la lista y en «Guíame». */
  nombre: string;
  /** Pantalla para agrupar la lista «¿Qué tutoriales tienes?» (ej. "Mesas y QR"). */
  grupo: string;
  /** Dónde empieza (puede llevar «?…»). Al empezar, Toqui lleva a la persona ahí. */
  ruta: string;
  /**
   * Palabras clave (sin tildes, en minúsculas): coincide si la pregunta tiene TODAS las palabras de
   * algún grupo. Gana el grupo más largo (el más específico). Gratis: no usa IA.
   */
  claves: string[][];
  /**
   * Para que Claude reconozca el tutorial: qué logra y cómo lo pediría alguien con sus palabras
   * (ej. «que mis clientes pidan desde su celular»). Va en las instrucciones fijas (en caché).
   */
  descripcion?: string;
  pasos: PasoTutorial[];
  /** Mensaje al terminar. */
  final: string;
  /** data-tour del elemento junto al que se queda Toqui al terminar. */
  anclaFinal?: string;
  /** No sale en la lista ni se elige por palabras (por ejemplo, la bienvenida). */
  oculto?: true;
};

/** Ítem de la lista «Primeros pasos»: abre su tutorial y se marca al terminarlo. */
export type PrimerPaso = { tutorial: string; texto: string };

/** Explicaciones del modo «¿Qué es esto?»: la clave es el valor de data-ayuda="…". */
export type Ayudas = Record<string, { titulo: string; texto: string }>;

/** Todo lo que un panel le pasa a Toqui para activar los tutoriales (datos simples, sin funciones). */
export type ConfigGuia = {
  /** Prefijo para guardar en el navegador lo visto y el avance (uno por panel). */
  clave: string;
  tutoriales: Tutorial[];
  primerosPasos?: PrimerPaso[];
  ayudas?: Ayudas;
  /** id del tutorial oculto que se ofrece la primera vez («¿Te muestro … en 1 minuto?»). */
  bienvenida?: { tutorial: string; pregunta: string };
};
