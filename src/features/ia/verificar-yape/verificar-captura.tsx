"use client";

import { useState, useTransition } from "react";
import { Boton } from "@/components/ui";
import type { CuentaACobrar } from "../../pago-cierre/pago-logica";
import { verificarCapturaYapeAction } from "./actions";
import { RecortarCaptura, type Recorte } from "./recortar-captura";
import { LECTURA_VACIA, MENSAJE_SIN_IA, type LecturaCaptura, type Veredicto } from "./reglas";

// US-166: la IA PROPONE el monto y el n.º de operación leídos de la captura recortada y dice si
// coinciden con la cuenta. La caja revisa y registra con su botón de siempre («Registrar Yape»).

// Verde, rojo y naranja. «No se pudo leer» no es un estado: es un aviso con los campos vacíos.
const ESTILO: Record<Exclude<Veredicto["estado"], "ILEGIBLE">, string> = {
  COINCIDE: "border-exito-borde bg-exito-fondo text-exito-texto",
  NO_COINCIDE: "border-peligro-borde bg-peligro-fondo text-peligro-texto",
  POSIBLE_DUPLICADO: "border-aviso-borde bg-aviso-fondo text-aviso-texto",
};
const ICONO = { COINCIDE: "✓", NO_COINCIDE: "✕", POSIBLE_DUPLICADO: "!" } as const;

export function VerificarCaptura({ cuenta, alLeer, editado }: {
  cuenta: CuentaACobrar;
  /** Rellena los campos del formulario. Con la IA caída llega la lectura vacía. */
  alLeer: (lectura: LecturaCaptura) => void;
  /** La caja cambió los campos después de la lectura. */
  editado: boolean;
}) {
  const [recorte, setRecorte] = useState<Recorte | null>(null);
  const [veredicto, setVeredicto] = useState<Veredicto | null>(null);
  const [aviso, setAviso] = useState("");
  const [verificando, startTransition] = useTransition();

  function alRecortar(nuevo: Recorte | null) {
    setRecorte(nuevo);
    setVeredicto(null);
    setAviso("");
  }

  function verificar() {
    if (!recorte) return;
    setVeredicto(null);
    setAviso("");
    const datos = new FormData();
    datos.set("tipo", cuenta.tipo);
    datos.set("id", cuenta.id);
    datos.set("captura", recorte.imagen, "captura");
    startTransition(async () => {
      try {
        const r = await verificarCapturaYapeAction(datos);
        if (r.ok && r.veredicto.estado !== "ILEGIBLE") {
          alLeer(r.lectura);
          setVeredicto(r.veredicto);
        } else {
          alLeer(LECTURA_VACIA); // campos vacíos para escribir a mano
          setAviso(r.ok ? MENSAJE_SIN_IA : r.mensaje);
        }
      } catch {
        // Sin conexión o error del servidor: el cobro sigue a mano, como siempre.
        alLeer(LECTURA_VACIA);
        setAviso(MENSAJE_SIN_IA);
      }
    });
  }

  return (
    <section aria-labelledby="verificar-captura" className="rounded-xl border border-borde bg-superficie-suave p-4">
      <h3 id="verificar-captura" className="font-semibold">Verificar captura con IA (opcional)</h3>
      <p className="mt-1 text-sm text-texto-suave">
        Sube la captura que te muestra el cliente y recórtala. La IA solo propone los datos: tú revisas y registras.
      </p>

      <div className="mt-3 grid gap-3">
        <RecortarCaptura alRecortar={alRecortar} deshabilitado={verificando} />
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
            <p className="mt-1 text-sm">Revisa los datos de abajo y pulsa «Registrar Yape» si todo está bien.</p>
            {editado && <p className="mt-1 text-sm">Cambiaste los datos: este resultado era para lo que leyó la IA.</p>}
          </div>
        )}
        {aviso && <p role="status" data-testid="aviso-yape" className="rounded-lg border border-borde bg-superficie p-3 text-sm">{aviso}</p>}
      </div>
    </section>
  );
}
