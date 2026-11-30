"use client";

import { useRef, useState } from "react";
import { Boton } from "@/components/ui";
import { interpretarDictado } from "./actions";
import type { LineaDictada } from "./reglas";

type Reconocimiento = { lang: string; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start: () => void };
type ConstructorVoz = new () => Reconocimiento;

export function Dictado({ aplicar, disabled }: { aplicar: (lineas: LineaDictada[]) => { ok: true } | { ok: false; motivo: string }; disabled: boolean }) {
  const [texto, setTexto] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [esperando, setEsperando] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [fragmentos, setFragmentos] = useState<string[]>([]);
  const [textoRevisado, setTextoRevisado] = useState("");
  const campoTexto = useRef<HTMLTextAreaElement>(null);

  function dictar() {
    const navegador = window as unknown as { SpeechRecognition?: ConstructorVoz; webkitSpeechRecognition?: ConstructorVoz };
    const Voz = navegador.SpeechRecognition ?? navegador.webkitSpeechRecognition;
    if (!Voz) { setMensaje("Este navegador no permite voz. Escribe el pedido abajo."); return; }
    try {
      const voz = new Voz(); voz.lang = "es-PE";
      voz.onresult = (evento) => { setTexto(evento.results[0][0].transcript); setFragmentos([]); };
      voz.onerror = (evento) => {
        const detalle = evento.error === "not-allowed" || evento.error === "service-not-allowed"
          ? "Revisa el permiso del micrófono en el navegador y en Windows."
          : evento.error === "audio-capture" ? "No se encontró un micrófono disponible."
            : evento.error === "network" ? "El reconocimiento de voz necesita conexión de red."
              : "No se pudo usar el micrófono.";
        setMensaje(`${detalle} Escribe el pedido abajo.`); setEscuchando(false);
      };
      voz.onend = () => setEscuchando(false);
      voz.start(); setEscuchando(true); setMensaje("");
    } catch { setMensaje("No se pudo usar el micrófono. Escribe el pedido abajo."); }
  }

  async function interpretar() {
    setEsperando(true); setMensaje(""); setFragmentos([]);
    try {
      const resultado = await interpretarDictado(texto);
      if (!resultado.ok) { setMensaje(resultado.motivo); return; }
      const aplicado = aplicar(resultado.items);
      if (!aplicado.ok) { setMensaje(aplicado.motivo); return; }
      setTextoRevisado(texto);
      setTexto("");
      setFragmentos(resultado.fragmentos);
      setMensaje(resultado.pendiente ? "Hay partes sin reconocer o que requieren revisión. Elígelas manualmente en la carta y revisa el texto." : "Revisa los productos antes de registrar el pedido.");
    } catch { setMensaje("No se pudo interpretar el pedido. Agrégalo desde la carta."); }
    finally { setEsperando(false); }
  }
  return <div className="mb-4 grid gap-3 rounded-xl border border-borde p-4">
    <h3 className="font-semibold">Dictar pedido</h3>
    <p className="text-sm">No incluyas nombres ni datos personales. Revisa la propuesta antes de registrar.</p>
    <Boton type="button" variante="secundario" onClick={dictar} disabled={disabled || escuchando}>{escuchando ? "Escuchando…" : "🎤 Dictar"}</Boton>
    <label className="grid gap-2">Texto del pedido<textarea ref={campoTexto} value={texto} disabled={esperando} onChange={(e) => { setTexto(e.target.value); setFragmentos([]); setMensaje(""); }} maxLength={1000} rows={3} className="w-full rounded-lg border border-borde bg-superficie p-3" /></label>
    <Boton type="button" onClick={interpretar} disabled={disabled || esperando || !texto.trim()}>{esperando ? "Interpretando…" : "Interpretar pedido"}</Boton>
    {mensaje && <p role="status" className="text-sm">{mensaje}</p>}
    {fragmentos.length > 0 && <div className="rounded-lg border border-aviso-borde bg-aviso-fondo p-3" aria-label="Fragmentos para revisar">
      <p className="font-semibold">Revisa cada fragmento</p>
      <p className="text-sm">Corrige el texto o elige el producto en la carta. Vuelve a interpretar si cambias el texto.</p>
      <ul className="mt-2 grid gap-2">{fragmentos.map((fragmento, indice) => <li key={`${indice}-${fragmento}`} className="flex flex-wrap items-center gap-2">
        <mark className="break-all rounded bg-superficie px-2 py-1 text-texto">{fragmento}</mark>
        <Boton type="button" variante="secundario" onClick={() => {
          const original = texto || textoRevisado;
          const inicio = original.indexOf(fragmento);
          if (!texto) setTexto(original);
          requestAnimationFrame(() => {
            campoTexto.current?.focus();
            if (inicio >= 0) campoTexto.current?.setSelectionRange(inicio, inicio + fragmento.length);
          });
        }}>Corregir {indice + 1}</Boton>
        <a className="underline" href="#titulo-carta">Elegir en la carta</a>
      </li>)}</ul>
    </div>}
  </div>;
}
