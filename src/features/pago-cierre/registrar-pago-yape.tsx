"use client";

import { useState, useTransition } from "react";
import { Boton } from "@/components/ui";
import { formatearPrecio } from "@/features/carta/formato";
import { VerificadorYape } from "@/features/ia/verificar-yape";
import type { LecturaCaptura } from "@/features/ia/verificar-yape/reglas";
import { registrarPagoYapeAction } from "./actions";
import { centimosATexto, normalizarReferencia, parsearSoles, validarPagoYape, type CuentaACobrar } from "./pago-logica";

// US-023: el cliente paga al Yape del restaurante y el cajero anota el monto y el
// n.º de operación. El pago queda "Por verificar": no baja el saldo todavía.
// US-166: la IA puede rellenar esos campos leyendo la captura recortada; solo es una
// propuesta: la caja revisa y registra con el mismo botón de siempre.

const soles = (centimos: number) => formatearPrecio(centimos / 100);

export function RegistrarPagoYape({ cuenta, saldoCentimos, correo = "" }: { cuenta: CuentaACobrar; saldoCentimos: number; correo?: string }) {
  const [monto, setMonto] = useState(saldoCentimos > 0 ? centimosATexto(saldoCentimos) : "");
  const [referencia, setReferencia] = useState("");
  const [clave, setClave] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [exito, setExito] = useState("");
  const [guardando, startTransition] = useTransition();
  const [leidoPorIA, setLeidoPorIA] = useState(false);
  const [editado, setEditado] = useState(false);

  // Si la IA no pudo leer, la lectura llega vacía: los campos quedan en blanco para escribir a mano.
  function alLeer(lectura: LecturaCaptura) {
    setMonto(lectura.monto !== null ? lectura.monto.toFixed(2) : "");
    setReferencia(lectura.numeroOperacion ?? "");
    setLeidoPorIA(lectura.monto !== null || lectura.numeroOperacion !== null);
    setEditado(false);
  }

  function editar(cambiar: (valor: string) => void) {
    return (e: React.ChangeEvent<HTMLInputElement>) => {
      cambiar(e.target.value);
      if (leidoPorIA) setEditado(true);
    };
  }

  function registrar(evento: React.FormEvent) {
    evento.preventDefault();
    setError("");
    setExito("");
    const invalido = validarPagoYape(parsearSoles(monto), normalizarReferencia(referencia), saldoCentimos);
    if (invalido) {
      setError(invalido);
      return;
    }
    startTransition(async () => {
      try {
        const resultado = await registrarPagoYapeAction(cuenta, monto, referencia, clave, correo);
        if (!resultado.ok) {
          setError(resultado.mensaje);
          return;
        }
        setExito("Yape registrado como «Por verificar». Confírmalo abajo cuando veas el pago en el Yape del negocio.");
        setClave(crypto.randomUUID());
        setReferencia("");
        setLeidoPorIA(false);
      } catch {
        setError("No se pudo conectar. Revisa tu conexión y vuelve a pulsar «Registrar Yape».");
      }
    });
  }

  return (
    <div>
      {exito && (
        <p role="status" className="rounded-lg border border-info-borde bg-info-fondo p-3 font-semibold text-info-texto">
          {exito}
        </p>
      )}

      {saldoCentimos <= 0 ? (
        <p className="mt-3 text-texto-suave">La cuenta no tiene saldo pendiente.</p>
      ) : (
        <>
        <div className="mt-4">
          <VerificadorYape objetivo={{ modo: "COBRO", cuenta }} alLeer={alLeer} editado={editado} botonConfirmar="Registrar Yape" />
        </div>
        <form onSubmit={registrar} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
          {leidoPorIA && (
            <p className="text-sm font-medium sm:col-span-2">
              Datos propuestos por la IA desde la captura: revísalos antes de registrar.
            </p>
          )}
          <label className="block text-sm font-medium">
            Monto (S/)
            <input
              inputMode="decimal"
              autoComplete="off"
              className="mt-1 min-h-11 w-full rounded-lg border border-borde px-3 text-lg"
              value={monto}
              onChange={editar(setMonto)}
              aria-describedby="ayuda-monto-yape"
            />
            <span id="ayuda-monto-yape" className="mt-1 block text-xs text-texto-suave">
              Saldo pendiente: {soles(saldoCentimos)}.
            </span>
          </label>

          <label className="block text-sm font-medium">
            N.º de operación de Yape
            <input
              autoComplete="off"
              className="mt-1 min-h-11 w-full rounded-lg border border-borde px-3 text-lg"
              value={referencia}
              onChange={editar(setReferencia)}
              placeholder="Ej. 12345678"
              maxLength={40}
            />
          </label>

          <p className="text-sm text-texto-suave sm:col-span-2">
            El pago no se descuenta hasta confirmarlo. Confírmalo solo cuando veas el dinero en el Yape del
            negocio: una captura del cliente no es suficiente.
          </p>

          {error && <p role="alert" className="text-peligro-texto sm:col-span-2">{error}</p>}

          <Boton type="submit" tamano="lg" disabled={guardando} className="sm:col-span-2">
            {guardando ? "Registrando…" : "Registrar Yape"}
          </Boton>
        </form>
        </>
      )}
    </div>
  );
}
