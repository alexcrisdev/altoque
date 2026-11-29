// US-166: cálculos del recorte de la captura (lógica pura, sin navegador).
// La zona se guarda en fracciones de la imagen (0 a 1): así no depende del tamaño en pantalla.

export type Zona = { x: number; y: number; ancho: number; alto: number };
export type Punto = { x: number; y: number };

/** Archivo que se puede elegir: los mismos tipos y tope que acepta el servidor. */
export const TIPOS_ARCHIVO = ["image/png", "image/jpeg", "image/webp"];
export const MAX_BYTES_ARCHIVO = 2 * 1024 * 1024;
/** Lo que se envía: menos de 1 MB (límite de las acciones de servidor) con margen. */
export const MAX_BYTES_RECORTE = 900 * 1024;
export const LADO_MAXIMO = 1600; // px del recorte enviado
export const ZONA_MINIMA = 0.04; // zonas más chicas que el 4 % de un lado no sirven
const PASO = 0.02; // flechas del teclado: 2 % por toque

export const MENSAJE_ARCHIVO = "Elige una captura PNG, JPG o WEBP de hasta 2 MB.";

export function archivoValido(tipo: string, bytes: number): boolean {
  return TIPOS_ARCHIVO.includes(tipo) && bytes > 0 && bytes <= MAX_BYTES_ARCHIVO;
}

const limitar = (n: number) => Math.min(Math.max(n, 0), 1);

/** Punto de la pantalla → fracción dentro del rectángulo de la imagen. */
export function aFraccion(clienteX: number, clienteY: number, caja: { left: number; top: number; width: number; height: number }): Punto {
  return {
    x: caja.width > 0 ? limitar((clienteX - caja.left) / caja.width) : 0,
    y: caja.height > 0 ? limitar((clienteY - caja.top) / caja.height) : 0,
  };
}

/** Zona entre dos puntos (en cualquier dirección del arrastre). */
export function zonaEntre(a: Punto, b: Punto): Zona {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), ancho: Math.abs(a.x - b.x), alto: Math.abs(a.y - b.y) };
}

export function zonaValida(zona: Zona | null): zona is Zona {
  return !!zona && zona.ancho >= ZONA_MINIMA && zona.alto >= ZONA_MINIMA;
}

/** Teclado: sin zona, crea una al centro; flechas la mueven y con Shift la agrandan o achican. */
export function moverConTeclado(zona: Zona | null, tecla: string, conShift: boolean): Zona | null {
  const flechas: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const dir = flechas[tecla];
  if (!dir) return null;
  if (!zona) return { x: 0.2, y: 0.2, ancho: 0.6, alto: 0.6 };
  const [dx, dy] = dir;
  if (conShift) {
    const ancho = Math.min(Math.max(zona.ancho + dx * PASO, ZONA_MINIMA), 1 - zona.x);
    const alto = Math.min(Math.max(zona.alto + dy * PASO, ZONA_MINIMA), 1 - zona.y);
    return { ...zona, ancho, alto };
  }
  return {
    ...zona,
    x: Math.min(Math.max(zona.x + dx * PASO, 0), 1 - zona.ancho),
    y: Math.min(Math.max(zona.y + dy * PASO, 0), 1 - zona.alto),
  };
}

/** Zona en fracciones → píxeles de la imagen original, y tamaño de salida (lado mayor ≤ LADO_MAXIMO). */
export function medidasRecorte(zona: Zona, anchoImagen: number, altoImagen: number) {
  const origen = {
    x: Math.round(zona.x * anchoImagen),
    y: Math.round(zona.y * altoImagen),
    ancho: Math.max(1, Math.round(zona.ancho * anchoImagen)),
    alto: Math.max(1, Math.round(zona.alto * altoImagen)),
  };
  const escala = Math.min(1, LADO_MAXIMO / Math.max(origen.ancho, origen.alto));
  return { origen, salida: { ancho: Math.max(1, Math.round(origen.ancho * escala)), alto: Math.max(1, Math.round(origen.alto * escala)) } };
}
