"use client";

import { useEffect, useRef, useState } from "react";
import { Boton } from "@/components/ui";
import {
  MAX_BYTES_RECORTE, MENSAJE_ARCHIVO, aFraccion, archivoValido, medidasRecorte, moverConTeclado, zonaEntre, zonaValida,
  type Punto, type Zona,
} from "./recorte-logica";

// US-166: recorte OBLIGATORIO de la captura de Yape con canvas nativo (sin librerías).
// Pointer events: sirve igual con el dedo, el mouse o un lápiz. También con flechas del teclado.
// La imagen nunca sale del navegador sin recortar y no se guarda en ningún lado.
//
// Seguridad (CodeQL «DOM text reinterpreted as HTML»): el archivo elegido NUNCA se convierte en
// texto (URL, data URL o HTML) dentro de la página. Se valida su tipo, se decodifica con
// createImageBitmap y se PINTA en un <canvas>: no hay <img src> ni innerHTML con datos del usuario.

export type Recorte = { imagen: Blob };

/** Imagen que ya trae el servidor (captura del cliente, US-102), en base64. */
export type ImagenInicial = { tipo: "image/png" | "image/jpeg" | "image/webp"; base64: string };

/** base64 → Blob, sin pasar por URLs ni por el HTML de la página. */
function aBlobDesdeBase64({ tipo, base64 }: ImagenInicial): Blob {
  return new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: tipo });
}

async function aBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  for (const calidad of [0.9, 0.8, 0.7, 0.6, 0.5]) {
    let blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", calidad));
    // Navegadores sin webp devuelven png: entonces jpeg.
    if (blob && blob.type !== "image/webp") blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", calidad));
    if (blob && blob.size <= MAX_BYTES_RECORTE) return blob;
  }
  return null;
}

/** Pinta una imagen ya decodificada (o un recorte) en un canvas de la página, a su tamaño real. */
function pintar(lienzo: HTMLCanvasElement | null, fuente: ImageBitmap | HTMLCanvasElement | null) {
  if (!lienzo || !fuente) return;
  lienzo.width = fuente.width;
  lienzo.height = fuente.height;
  lienzo.getContext("2d")?.drawImage(fuente, 0, 0);
}

export function RecortarCaptura({ alRecortar, deshabilitado = false, imagenInicial }: {
  alRecortar: (recorte: Recorte | null) => void;
  deshabilitado?: boolean;
  /** Si viene, se abre directo en el recortador y no se pide archivo. */
  imagenInicial?: ImagenInicial;
}) {
  const [original, setOriginal] = useState<ImageBitmap | null>(null);
  const [recortado, setRecortado] = useState<HTMLCanvasElement | null>(null);
  const [zona, setZona] = useState<Zona | null>(null);
  const [error, setError] = useState("");
  const inicio = useRef<Punto | null>(null);
  const lienzoOriginal = useRef<HTMLCanvasElement>(null);
  const lienzoRecorte = useRef<HTMLCanvasElement>(null);
  const decodificada = useRef<ImageBitmap | null>(null);
  const entradaRef = useRef<HTMLInputElement>(null);

  // Libera la imagen decodificada al cambiarla (en cambiarOriginal) o al salir de la pantalla.
  useEffect(() => () => decodificada.current?.close(), []);
  useEffect(() => pintar(lienzoOriginal.current, original), [original, recortado]);
  useEffect(() => pintar(lienzoRecorte.current, recortado), [recortado]);

  function cambiarOriginal(nueva: ImageBitmap | null) {
    decodificada.current?.close();
    decodificada.current = nueva;
    setOriginal(nueva);
  }

  function cambiarRecorte(lienzo: HTMLCanvasElement | null, imagen: Blob | null) {
    setRecortado(lienzo);
    alRecortar(imagen ? { imagen } : null);
  }

  async function procesar(entrada: HTMLInputElement) {
    const archivo = entrada.files?.[0];
    setError("");
    setZona(null);
    cambiarRecorte(null, null);
    cambiarOriginal(null);
    if (!archivo) return;
    // Solo PNG, JPG o WebP de hasta 4 MB (el servidor lo vuelve a revisar).
    if (!archivoValido(archivo.type, archivo.size)) {
      setError(MENSAJE_ARCHIVO);
      entrada.value = "";
      return;
    }
    try {
      cambiarOriginal(await createImageBitmap(archivo));
    } catch {
      setError("No pudimos abrir esa imagen. Prueba con otra captura PNG, JPG o WebP.");
      entrada.value = "";
    }
  }

  async function elegir(evento: React.ChangeEvent<HTMLInputElement>) {
    await procesar(evento.target);
  }

  // Un archivo elegido antes de que React active la pantalla (conexión lenta) no dispara onChange:
  // se procesa una vez al montar.
  useEffect(() => {
    if (entradaRef.current?.files?.length) void procesar(entradaRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar
  }, []);

  // Captura del cliente que trae el servidor: se decodifica y queda lista para recortar.
  useEffect(() => {
    if (!imagenInicial) return;
    let activo = true;
    createImageBitmap(aBlobDesdeBase64(imagenInicial))
      .then((bitmap) => { if (activo) cambiarOriginal(bitmap); else bitmap.close(); })
      .catch(() => { if (activo) setError("No pudimos abrir esa captura."); });
    return () => { activo = false; };
  }, [imagenInicial]);

  const punto = (e: React.PointerEvent) => aFraccion(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());

  function bajar(e: React.PointerEvent<HTMLDivElement>) {
    if (deshabilitado || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* algunos navegadores no lo permiten */ }
    inicio.current = punto(e);
    setZona(zonaEntre(inicio.current, inicio.current));
  }

  function mover(e: React.PointerEvent<HTMLDivElement>) {
    if (!inicio.current) return;
    e.preventDefault();
    setZona(zonaEntre(inicio.current, punto(e)));
  }

  function soltar(e: React.PointerEvent<HTMLDivElement>) {
    if (!inicio.current) return;
    const final = zonaEntre(inicio.current, punto(e));
    inicio.current = null;
    setZona(zonaValida(final) ? final : null);
  }

  function tecla(e: React.KeyboardEvent<HTMLDivElement>) {
    const nueva = moverConTeclado(zona, e.key, e.shiftKey);
    if (!nueva) return;
    e.preventDefault();
    setZona(nueva);
  }

  async function recortar() {
    if (!original || !zonaValida(zona)) return;
    setError("");
    const { origen, salida } = medidasRecorte(zona, original.width, original.height);
    const canvas = document.createElement("canvas");
    canvas.width = salida.ancho;
    canvas.height = salida.alto;
    const contexto = canvas.getContext("2d");
    if (!contexto) {
      setError("Este navegador no pudo recortar la imagen.");
      return;
    }
    contexto.fillStyle = "white";
    contexto.fillRect(0, 0, salida.ancho, salida.alto);
    contexto.drawImage(original, origen.x, origen.y, origen.ancho, origen.alto, 0, 0, salida.ancho, salida.alto);
    const blob = await aBlob(canvas);
    if (!blob) {
      setError("El recorte sigue muy grande. Marca una zona más chica.");
      return;
    }
    cambiarRecorte(canvas, blob);
  }

  return (
    <div className="grid gap-3">
      {!imagenInicial && <label className="block text-sm font-medium">
        Captura del Yape (PNG, JPG o WEBP, hasta 4 MB)
        <input
          ref={entradaRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={elegir}
          disabled={deshabilitado}
          className="mt-1 block w-full min-h-11 text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-borde file:bg-superficie-suave file:px-3"
        />
      </label>}

      {error && <p role="alert" className="text-peligro-texto">{error}</p>}

      {original && !recortado && (
        <>
          <p id="ayuda-recorte" className="text-sm text-texto-suave">
            Arrastra con el dedo sobre la captura para marcar <strong>solo el monto, el destinatario (a quién se
            pagó), la fecha y el n.º de operación</strong>. Deja fuera el nombre y el celular del cliente. Con teclado: flechas para mover y
            Shift + flechas para cambiar el tamaño.
          </p>
          <div
            role="group"
            aria-label="Zona de recorte de la captura"
            aria-describedby="ayuda-recorte"
            tabIndex={0}
            data-testid="zona-recorte"
            onPointerDown={bajar}
            onPointerMove={mover}
            onPointerUp={soltar}
            onPointerCancel={soltar}
            onKeyDown={tecla}
            className="relative mx-auto w-full max-w-md cursor-crosshair select-none overflow-hidden rounded-lg border border-borde focus-visible:outline-2 focus-visible:outline-marca"
            style={{ touchAction: "none" }}
          >
            <canvas ref={lienzoOriginal} role="img" aria-label="Captura del Yape para recortar" className="block h-auto w-full" />
            {zona && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute border-2 border-marca"
                style={{
                  left: `${zona.x * 100}%`, top: `${zona.y * 100}%`, width: `${zona.ancho * 100}%`, height: `${zona.alto * 100}%`,
                  boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.45)",
                }}
              />
            )}
          </div>
          <Boton type="button" variante="secundario" onClick={recortar} disabled={deshabilitado || !zonaValida(zona)}>
            Recortar
          </Boton>
        </>
      )}

      {recortado && (
        <div className="grid gap-2">
          <p className="text-sm font-medium">Recorte que se enviará a revisar:</p>
          <canvas ref={lienzoRecorte} role="img" aria-label="Recorte de la captura del Yape"
            className="mx-auto h-auto max-h-48 w-auto max-w-full rounded-lg border border-borde" />
          <Boton type="button" variante="secundario" onClick={() => cambiarRecorte(null, null)} disabled={deshabilitado}>
            Volver a recortar
          </Boton>
        </div>
      )}
    </div>
  );
}
