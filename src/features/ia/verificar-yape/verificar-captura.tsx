"use client";

import { useState, useTransition } from "react";
import { Boton } from "@/components/ui";
import { cargarCapturaClienteAction, verificarCapturaYapeAction } from "./actions";
import { datosVerificacion, type ObjetivoVerificacion } from "./objetivo";
import { RecortarCaptura, type ImagenInicial, type Recorte } from "./recortar-captura";
import { LECTURA_VACIA, MENSAJE_SIN_IA, type LecturaCaptura, type Veredicto } from "./reglas";

// US-166: componente REUTILIZABLE. La IA PROPONE lo leído de la captura recortada y dice si coincide;
// la persona revisa y confirma con el botón de siempre de su pantalla (nunca lo hace este componente).
// - Caja: objetivo { modo: "COBRO", cuenta } → compara con el saldo; rellena «Registrar Yape».
// - Cuentas del admin: objetivo { modo: "PAGO", pagoId } → compara con un Yape «Por verificar»;
//   la persona decide con «Confirmar recepción» o «Rechazar».

// Verde, rojo y naranja. «No se pudo leer» no es un estado: es un aviso con los campos vacíos.
const ESTILO: Record<Exclude<Veredicto["estado"], "ILEGIBLE">, string> = {
  COINCIDE: "border-exito-borde bg-exito-fondo text-exito-texto",
  NO_COINCIDE: "border-peligro-borde bg-peligro-fondo text-peligro-texto",
  POSIBLE_DUPLICADO: "border-aviso-borde bg-aviso-fondo text-aviso-texto",
};
const ICONO = { COINCIDE: "✓", NO_COINCIDE: "✕", POSIBLE_DUPLICADO: "!" } as const;

export function VerificadorYape({ objetivo, alLeer, editado = false, botonConfirmar, idTitulo = "verificar-captura" }: {
  objetivo: ObjetivoVerificacion;
  /** Opcional: rellena los campos del formulario. Si la IA no pudo leer, llega la lectura vacía. */
  alLeer?: (lectura: LecturaCaptura) => void;
  /** La persona cambió los campos después de la lectura. */
  editado?: boolean;
  /** Botón con el que la persona confirma en su pantalla, ej. «Registrar Yape» o «Confirmar recepción». */
  botonConfirmar: string;
  /** Id del título: único si hay varios verificadores en la misma pantalla. */
  idTitulo?: string;
}) {
  const [recorte, setRecorte] = useState<Recorte | null>(null);
  const [veredicto, setVeredicto] = useState<Veredicto | null>(null);
  const [aviso, setAviso] = useState("");
  const [verificando, startTransition] = useTransition();
  // Modo CAPTURA: la captura del cliente se trae del servidor al tocar «Verificar con IA».
  const [captura, setCaptura] = useState<{ imagen: ImagenInicial; billetera: "Yape" | "Plin" } | null>(null);
  const [cargando, startCargar] = useTransition();

  function alRecortar(nuevo: Recorte | null) {
    setRecorte(nuevo);
    setVeredicto(null);
    setAviso("");
  }

  function verificar() {
    if (!recorte) return;
    setVeredicto(null);
    setAviso("");
    const datos = datosVerificacion(objetivo, recorte.imagen);
    startTransition(async () => {
      try {
        const r = await verificarCapturaYapeAction(datos);
        if (r.ok && r.veredicto.estado !== "ILEGIBLE") {
          alLeer?.(r.lectura);
          setVeredicto(r.veredicto);
        } else {
          alLeer?.(LECTURA_VACIA); // campos vacíos para escribir a mano
          setAviso(r.ok ? MENSAJE_SIN_IA : r.mensaje);
        }
      } catch {
        // Sin conexión o error del servidor: el cobro sigue a mano, como siempre.
        alLeer?.(LECTURA_VACIA);
        setAviso(MENSAJE_SIN_IA);
      }
    });
  }

  function abrirCaptura() {
    if (objetivo.modo !== "CAPTURA") return;
    setAviso("");
    startCargar(async () => {
      try {
        const r = await cargarCapturaClienteAction(objetivo.capturaId);
        if (r.ok) setCaptura({ imagen: r.imagen, billetera: r.billetera });
        else setAviso(r.mensaje);
      } catch {
        setAviso("No se pudo abrir la captura. Intenta de nuevo.");
      }
    });
  }

  if (objetivo.modo === "CAPTURA" && !captura) {
    return (
      <div className="grid gap-2">
        <Boton type="button" variante="secundario" onClick={abrirCaptura} cargando={cargando} className="justify-self-start">
          {cargando ? "Abriendo captura…" : "🔍 Verificar con IA"}
        </Boton>
        {aviso && <p role="status" className="text-sm">{aviso}</p>}
      </div>
    );
  }

  return (
    <section aria-labelledby={idTitulo} className="rounded-xl border border-borde bg-superficie-suave p-4">
      <h3 id={idTitulo} className="font-semibold">
        {captura ? `Verificar captura de ${captura.billetera} con IA` : "Verificar captura con IA (opcional)"}
      </h3>
      <p className="mt-1 text-sm text-texto-suave">
        {captura
          ? "Recorta solo el monto, el destinatario, la fecha y el n.º de operación: el nombre y el celular del cliente no van a la IA."
          : "Sube la captura que te muestra el cliente y recórtala. La IA solo propone: tú revisas y confirmas."}
      </p>

      <div className="mt-3 grid gap-3">
        <RecortarCaptura alRecortar={alRecortar} deshabilitado={verificando} imagenInicial={captura?.imagen} />
        <Boton type="button" onClick={verificar} disabled={!recorte || verificando} cargando={verificando}>
          {verificando ? "Verificando…" : "Verificar captura"}
        </Boton>
        {!recorte && <p className="text-xs text-texto-suave">Primero recorta la captura para poder verificarla.</p>}
      </div>

      <div aria-live="polite" className="mt-3 empty:hidden">
        {veredicto && veredicto.estado !== "ILEGIBLE" && (
          <div className={`rounded-lg border p-3 ${ESTILO[veredicto.estado]}`} data-testid="veredicto-yape" data-estado={veredicto.estado}>
            <p className="font-semibold"><span aria-hidden="true">{ICONO[veredicto.estado]} </span>{veredicto.texto}</p>
            {veredicto.avisoDestinatario && <p className="mt-1 text-sm font-medium">{veredicto.avisoDestinatario}</p>}
            <p className="mt-1 text-sm">Revisa los datos y pulsa «{botonConfirmar}» solo si todo está bien.</p>
            {editado && <p className="mt-1 text-sm">Cambiaste los datos: este resultado era para lo que leyó la IA.</p>}
          </div>
        )}
        {aviso && <p role="status" data-testid="aviso-yape" className="rounded-lg border border-borde bg-superficie p-3 text-sm">{aviso}</p>}
      </div>
    </section>
  );
}
