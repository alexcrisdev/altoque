"use client";

import { useState, useTransition } from "react";
import { Boton } from "@/components/ui";
import { calcularCuadreAction, explicarCuadreAction } from "./actions";
import { soles, type CuadreDia, type Diferencia, type TipoReferencia } from "./cuadre-logica";

// US-167: «Cuadre del día» reutilizable (caja hoy; Cuentas del admin cuando lo aprueben).
// Los números vienen de la base; la diferencia la calcula el servidor con el efectivo contado.

const QUE_REVISAR: Record<TipoReferencia, string> = {
  SALDO: "Saldo pendiente",
  YAPE_POR_VERIFICAR: "Yape por verificar",
  EXCEPCION: "Cerrada con excepción",
  PAGO_RECHAZADO: "Pago rechazado hoy",
  DEVOLUCION: "Devolución hecha hoy",
};

const DIFERENCIA: Record<Diferencia["estado"], { clase: string; texto: (monto: string) => string }> = {
  CUADRA: { clase: "border-exito-borde bg-exito-fondo text-exito-texto", texto: () => "✓ Cuadra: el efectivo contado es igual al esperado" },
  FALTA: { clase: "border-peligro-borde bg-peligro-fondo text-peligro-texto", texto: (m) => `✕ Falta dinero: ${m}` },
  SOBRA: { clase: "border-aviso-borde bg-aviso-fondo text-aviso-texto", texto: (m) => `! Sobra dinero: ${m}` },
};

export function CuadreDelDia({ inicial }: { inicial: CuadreDia }) {
  const [cuadre, setCuadre] = useState(inicial);
  const [contado, setContado] = useState("");
  const [fondo, setFondo] = useState("");
  const [esperadoCajon, setEsperadoCajon] = useState<number | null>(null);
  const [diferencia, setDiferencia] = useState<Diferencia | null>(null);
  const [error, setError] = useState("");
  const [calculando, startTransition] = useTransition();
  const [explicacion, setExplicacion] = useState<{ texto: string; verificada: boolean } | null>(null);
  const [avisoToqui, setAvisoToqui] = useState("");
  const [explicando, startExplicar] = useTransition();

  // /caja se refresca sola: se toman los totales nuevos y, si cambió el efectivo esperado,
  // la diferencia anterior ya no vale (hay que volver a calcularla).
  const [previo, setPrevio] = useState(inicial);
  if (inicial !== previo) {
    setPrevio(inicial);
    setCuadre(inicial);
    if (inicial.efectivoCentimos !== cuadre.efectivoCentimos) setDiferencia(null);
  }

  function calcular(evento: React.FormEvent) {
    evento.preventDefault();
    setError("");
    startTransition(async () => {
      try {
        const r = await calcularCuadreAction(contado, fondo);
        if (!r.ok) {
          setError(r.mensaje);
          setDiferencia(null);
          setEsperadoCajon(null);
          return;
        }
        setCuadre(r.cuadre);
        setDiferencia(r.diferencia);
        setEsperadoCajon(r.esperadoCajonCentimos);
      } catch {
        setError("No se pudo conectar. Revisa tu conexión y vuelve a intentar.");
      }
    });
  }

  // Si la IA falla, el cuadre se ve igual: solo no aparece la explicación.
  function explicar() {
    setExplicacion(null);
    setAvisoToqui("");
    startExplicar(async () => {
      try {
        const r = await explicarCuadreAction(contado, fondo);
        if (r.ok) setExplicacion({ texto: r.texto, verificada: r.verificada });
        else setAvisoToqui(r.mensaje);
      } catch {
        setAvisoToqui("Toqui no está disponible ahora.");
      }
    });
  }

  const [anio, mes, dia] = cuadre.dia.split("-");
  return (
    <section aria-labelledby="cuadre-del-dia" className="min-w-0 rounded-2xl border border-borde bg-superficie p-5 sm:p-6" data-testid="cuadre-del-dia">
      <h2 id="cuadre-del-dia" className="text-xl font-semibold">Cuadre del día</h2>
      <p className="mt-1 text-sm text-texto-suave">
        {`${dia}/${mes}/${anio}`} · solo pagos confirmados hoy (hora de Lima).
      </p>

      <dl className="mt-4 grid gap-2 sm:grid-cols-3">
        {[
          ["Efectivo del día", cuadre.efectivoCentimos],
          ["Yape confirmado", cuadre.yapeCentimos],
          ["Tarjeta confirmada", cuadre.tarjetaCentimos],
        ].map(([nombre, centimos]) => (
          <div key={nombre} className="rounded-xl border border-borde bg-superficie-suave p-3">
            <dt className="text-sm text-texto-suave">{nombre}</dt>
            <dd className="text-xl font-bold tabular-nums">{soles(centimos as number)}</dd>
          </div>
        ))}
      </dl>

      <form onSubmit={calcular} className="mt-4 flex flex-wrap items-end gap-3" noValidate>
        <label className="grid min-w-40 flex-1 gap-1 text-sm font-medium">
          Fondo inicial (sencillo) (S/)
          <input
            inputMode="decimal"
            autoComplete="off"
            value={fondo}
            onChange={(e) => setFondo(e.target.value)}
            placeholder="Opcional, ej. 100.00"
            aria-describedby="ayuda-fondo"
            className="min-h-11 rounded-lg border border-borde px-3 text-lg"
          />
          <span id="ayuda-fondo" className="text-xs font-normal text-texto-suave">Si lo dejas vacío, vale 0.</span>
        </label>
        <label className="grid min-w-40 flex-1 gap-1 text-sm font-medium">
          Efectivo contado en caja (S/)
          <input
            inputMode="decimal"
            autoComplete="off"
            value={contado}
            onChange={(e) => setContado(e.target.value)}
            placeholder="Ej. 350.00"
            className="min-h-11 rounded-lg border border-borde px-3 text-lg"
          />
        </label>
        <Boton type="submit" variante="secundario" cargando={calculando}>
          {calculando ? "Calculando…" : "Calcular diferencia"}
        </Boton>
      </form>

      <div aria-live="polite" className="mt-3 empty:hidden">
        {error && <p role="alert" className="text-peligro-texto">{error}</p>}
        {!error && esperadoCajon !== null && (
          <p className="mb-2 text-sm" data-testid="esperado-cajon">
            Esperado en el cajón: <strong className="tabular-nums">{soles(esperadoCajon)}</strong> (fondo inicial + efectivo del día)
          </p>
        )}
        {!error && diferencia && (
          <p className={`rounded-lg border p-3 font-semibold ${DIFERENCIA[diferencia.estado].clase}`}
            data-testid="diferencia-cuadre" data-estado={diferencia.estado}>
            {DIFERENCIA[diferencia.estado].texto(soles(diferencia.montoCentimos))}
          </p>
        )}
      </div>

      <div className="mt-4 grid gap-2">
        <Boton type="button" onClick={explicar} cargando={explicando} className="justify-self-start">
          {explicando ? "Toqui está revisando…" : "Explicar con Toqui"}
        </Boton>
        <div aria-live="polite" className="empty:hidden">
          {explicacion && (
            <div className="rounded-lg border border-info-borde bg-info-fondo p-3 text-info-texto" data-testid="explicacion-toqui"
              data-verificada={explicacion.verificada}>
              <p className="whitespace-pre-line">{explicacion.texto}</p>
              {explicacion.verificada && (
                <p className="mt-1 text-xs">Toqui solo explica los números de arriba; revisa antes de corregir algo.</p>
              )}
            </div>
          )}
          {avisoToqui && <p role="status" className="text-sm text-texto-suave">{avisoToqui}</p>}
        </div>
      </div>

      <h3 className="mt-5 font-semibold">Qué revisar</h3>
      {cuadre.referencias.length === 0 ? (
        <p className="mt-1 text-sm text-texto-suave">Nada pendiente: no hay saldos, Yapes por verificar ni excepciones hoy.</p>
      ) : (
        <ul className="mt-2 grid gap-2">
          {cuadre.referencias.map((r, i) => (
            <li key={`${r.tipo}-${r.cuenta}-${i}`} className="flex flex-wrap justify-between gap-2 rounded-lg border border-borde px-3 py-2 text-sm">
              <span><strong>{r.cuenta}</strong> · {QUE_REVISAR[r.tipo]}</span>
              <span className="tabular-nums">{soles(r.montoCentimos)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
