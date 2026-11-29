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

export type Recorte = { imagen: Blob; vista: string };

async function aBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  for (const calidad of [0.9, 0.8, 0.7, 0.6, 0.5]) {
    let blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", calidad));
    // Navegadores sin webp devuelven png: entonces jpeg.
    if (blob && blob.type !== "image/webp") blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", calidad));
    if (blob && blob.size <= MAX_BYTES_RECORTE) return blob;
  }
  return null;
}

export function RecortarCaptura({ alRecortar, deshabilitado = false }: {
  alRecortar: (recorte: Recorte | null) => void;
  deshabilitado?: boolean;
}) {
  const [original, setOriginal] = useState<string | null>(null);
  const [zona, setZona] = useState<Zona | null>(null);
  const [recorte, setRecorte] = useState<Recorte | null>(null);
  const [error, setError] = useState("");
  const inicio = useRef<Punto | null>(null);
  const imagenRef = useRef<HTMLImageElement>(null);

  // Libera las imágenes del navegador al cambiarlas o al salir.
  useEffect(() => () => { if (original) URL.revokeObjectURL(original); }, [original]);
  useEffect(() => () => { if (recorte) URL.revokeObjectURL(recorte.vista); }, [recorte]);

  function cambiarRecorte(nuevo: Recorte | null) {
    setRecorte(nuevo);
    alRecortar(nuevo);
  }

  function elegir(evento: React.ChangeEvent<HTMLInputElement>) {
    const archivo = evento.target.files?.[0];
    setError("");
    setZona(null);
    cambiarRecorte(null);
    if (!archivo) return;
    if (!archivoValido(archivo.type, archivo.size)) {
      setError(MENSAJE_ARCHIVO);
      setOriginal(null);
      evento.target.value = "";
      return;
    }
    setOriginal(URL.createObjectURL(archivo));
  }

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
    const img = imagenRef.current;
    if (!img || !zonaValida(zona)) return;
    setError("");
    const { origen, salida } = medidasRecorte(zona, img.naturalWidth, img.naturalHeight);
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
    contexto.drawImage(img, origen.x, origen.y, origen.ancho, origen.alto, 0, 0, salida.ancho, salida.alto);
    const blob = await aBlob(canvas);
    if (!blob) {
      setError("El recorte sigue muy grande. Marca una zona más chica.");
      return;
    }
    cambiarRecorte({ imagen: blob, vista: URL.createObjectURL(blob) });
  }

  function volverARecortar() {
    cambiarRecorte(null);
  }

  return (
    <div className="grid gap-3">
      <label className="block text-sm font-medium">
        Captura del Yape (PNG, JPG o WEBP, hasta 4 MB)
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={elegir}
          disabled={deshabilitado}
          className="mt-1 block w-full min-h-11 text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-borde file:bg-superficie-suave file:px-3"
        />
      </label>

      {error && <p role="alert" className="text-peligro-texto">{error}</p>}

      {original && !recorte && (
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
            {/* eslint-disable-next-line @next/next/no-img-element -- imagen local del navegador (blob:), no se optimiza */}
            <img ref={imagenRef} src={original} alt="Captura del Yape para recortar" draggable={false} className="block h-auto w-full" />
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

      {recorte && (
        <div className="grid gap-2">
          <p className="text-sm font-medium">Recorte que se enviará a revisar:</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen local del navegador (blob:) */}
          <img src={recorte.vista} alt="Recorte de la captura del Yape" className="mx-auto max-h-48 w-auto rounded-lg border border-borde" />
          <Boton type="button" variante="secundario" onClick={volverARecortar} disabled={deshabilitado}>
            Volver a recortar
          </Boton>
        </div>
      )}
    </div>
  );
}
