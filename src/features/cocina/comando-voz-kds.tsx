"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Boton } from "../../components/ui";
import { AYUDA_COMANDO_COCINA, interpretarComando, interpretarLineaPorVoz, MAX_FRASE_COCINA, type ResultadoVoz, type CandidatoLineaVoz } from "./comandos-voz";
import { destinoCocina } from "./lectura-pedidos";
import type { PedidoCocina } from "./tipos";

type Reconocimiento = {
  lang: string;
  start(): void;
  abort(): void;
  onresult: ((evento: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

function obtenerReconocimiento() {
  const navegador = window as Window & {
    SpeechRecognition?: new () => Reconocimiento;
    webkitSpeechRecognition?: new () => Reconocimiento;
  };
  return navegador.SpeechRecognition ?? navegador.webkitSpeechRecognition;
}

function etiquetaPedido(pedido: PedidoCocina) {
  const destino = destinoCocina(pedido);
  return `pedido N.º ${pedido.numero} ${pedido.mesaNumero === null ? destino.toLowerCase() : "de " + destino}`;
}

export function ComandoVozKds({ pedidos, guardando, confirmar }: {
  pedidos: PedidoCocina[];
  guardando: boolean;
  confirmar: (pedido: PedidoCocina, lineaId?: string) => void;
}) {
  const [frase, setFrase] = useState("");
  const [escuchando, setEscuchando] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoVoz>({ ids: [] });
  const [lineas, setLineas] = useState<CandidatoLineaVoz[]>([]);
  const reconocimiento = useRef<Reconocimiento | null>(null);
  const solicitud = useRef(0);
  useEffect(() => {
    const documento = document as Document & { featurePolicy?: { allowsFeature: (nombre: string) => boolean } };
    if (!obtenerReconocimiento() || documento.featurePolicy?.allowsFeature("microphone") !== false) return;
    const [entrada] = performance.getEntriesByType("navigation");
    if (entrada && new URL(entrada.name).pathname !== window.location.pathname) window.location.reload();
  }, []);
  useEffect(() => () => {
    solicitud.current++;
    const actual = reconocimiento.current;
    if (actual) {
      actual.onend = actual.onerror = actual.onresult = null;
      actual.abort();
      reconocimiento.current = null;
    }
  }, []);

  const candidatos = pedidos.filter((p) => resultado.ids.includes(p.id));
  // Si una opción desaparece por una actualización, aún se debe elegir explícitamente.
  const pedido = resultado.ids.length === 1 ? candidatos[0] : undefined;
  const platos = lineas.flatMap(({ pedidoId, lineaId }) => {
    const orden = pedidos.find((p) => p.id === pedidoId);
    const item = orden?.items.find((i) => i.id === lineaId && i.estado === "PENDING");
    return orden && item ? [{ orden, lineaId, nombre: item.nombre }] : [];
  });
  function limpiarResultado() {
    setResultado({ ids: [] });
    setLineas([]);
  }

  async function buscar(texto: string) {
    const version = ++solicitud.current;
    setLineas([]);
    const local = interpretarComando(texto, pedidos);
    if (local !== "ambiguo") {
      setBuscando(false);
      setResultado(local);
      return;
    }
    const platos = interpretarLineaPorVoz(texto, pedidos);
    if (platos) {
      setResultado({ ids: [], mensaje: platos.length ? undefined : "Ese plato ya está listo o no figura en esa mesa." });
      setLineas(platos);
      return;
    }
    setBuscando(true);
    limpiarResultado();
    try {
      const { sugerirPedidoPorVoz } = await import("./voz-kds-actions");
      const sugerencia = await sugerirPedidoPorVoz(texto);
      if (version === solicitud.current) setResultado(sugerencia);
    } catch {
      if (version === solicitud.current) setResultado({ ids: [], mensaje: AYUDA_COMANDO_COCINA });
    } finally {
      if (version === solicitud.current) setBuscando(false);
    }
  }

  function activarMicrofono() {
    if (reconocimiento.current) return;
    const API = obtenerReconocimiento();
    const aviso = { ids: [], mensaje: "No pudimos usar el micrófono. Escribe el comando en el campo de texto." };
    limpiarResultado();
    if (!API) {
      setResultado(aviso);
      return;
    }
    try {
      const actual = new API();
      reconocimiento.current = actual;
      actual.lang = "es-PE";
      actual.onresult = (evento) => {
        const texto = evento.results[0]?.[0]?.transcript ?? "";
        setFrase(texto.slice(0, MAX_FRASE_COCINA));
        void buscar(texto);
      };
      actual.onerror = () => setResultado(aviso);
      actual.onend = () => {
        reconocimiento.current = null;
        setEscuchando(false);
      };
      actual.start();
      setEscuchando(true);
    } catch {
      reconocimiento.current = null;
      setEscuchando(false);
      setResultado(aviso);
    }
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!buscando && !escuchando) void buscar(frase);
  }

  return <section aria-label="Cocina por voz" className="space-y-3 rounded-xl border border-borde bg-superficie p-4 text-texto">
    <form onSubmit={enviar} className="flex flex-wrap items-end gap-3">
      <Boton type="button" variante="contorno" esquina="lg" disabled={buscando || escuchando || guardando}
        onClick={activarMicrofono}>
        <span aria-hidden="true">🎤</span> {escuchando ? "Escuchando…" : "Dictar comando"}
      </Boton>
      <label className="block min-w-0">
        <span className="block font-semibold">Comando de cocina</span>
        <input value={frase} maxLength={MAX_FRASE_COCINA} placeholder="Mesa 4 listo"
          onChange={(evento) => { setFrase(evento.target.value); limpiarResultado(); }}
          disabled={buscando || escuchando || guardando}
          className="w-full rounded-lg border border-borde bg-superficie px-3 py-2 text-texto" />
      </label>
      <Boton type="submit" variante="contorno" esquina="lg" disabled={!frase.trim() || buscando || escuchando || guardando}>
        Buscar pedido
      </Boton>
    </form>
    <p role="status">
      {buscando ? "Buscando el pedido…" : resultado.mensaje ?? (resultado.ids.length && !candidatos.length ? "El pedido ya no está en preparación." : "")}
    </p>
    {platos.length > 0 && <section aria-label="Confirmación del plato" className="space-y-3 rounded-xl border-2 border-borde p-4">
      {lineas.length > 1 && <p className="font-bold">¿Cuál de estos platos quieres marcar listo?</p>}
      {platos.map(({ orden, lineaId, nombre }) => <Boton key={lineaId} type="button" tamano="propio" esquina="lg"
        className="min-h-14 w-full px-4 py-3 text-xl font-bold" disabled={guardando} onClick={() => {
          if (lineas.length > 1) { setLineas([{ pedidoId: orden.id, lineaId }]); return; }
          limpiarResultado();
          setFrase("");
          confirmar(orden, lineaId);
        }}>
        {lineas.length > 1 ? `Elegir ${nombre} del ${etiquetaPedido(orden)}` : `¿Marcar listo ${nombre} del ${etiquetaPedido(orden)}?`}
      </Boton>)}
      <Boton type="button" variante="contorno" esquina="lg" onClick={limpiarResultado}>Cancelar</Boton>
    </section>}
    {!!candidatos.length && <section aria-label="Confirmación del comando" className="space-y-3 rounded-xl border-2 border-borde p-4">
      {pedido ? <Boton type="button" tamano="propio" esquina="lg" className="min-h-14 w-full px-4 py-3 text-xl font-bold"
        disabled={guardando} onClick={() => { setResultado({ ids: [] }); setFrase(""); confirmar(pedido); }}>
        ¿Marcar listo el {etiquetaPedido(pedido)}?
      </Boton> : <>
        <p className="text-xl font-bold">¿Cuál de estos pedidos quieres marcar listo?</p>
        <ul className="space-y-2">{candidatos.map((candidato) => <li key={candidato.id}>
          <Boton type="button" variante="contorno" esquina="lg" disabled={guardando}
            onClick={() => setResultado({ ids: [candidato.id] })}>
            Elegir {etiquetaPedido(candidato)} · {candidato.items.map((item) => item.nombre).join(", ")}
          </Boton>
        </li>)}</ul>
      </>}
      <Boton type="button" variante="contorno" esquina="lg" onClick={() => setResultado({ ids: [] })}>Cancelar</Boton>
    </section>}
  </section>;
}
