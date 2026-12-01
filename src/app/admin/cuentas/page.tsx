import Link from "next/link";
import { Suspense } from "react";
import { Insignia, MensajeEstado } from "@/components/ui";
import { requerirPanel } from "@/features/auth/sesion";
import { formatearPrecio } from "@/features/carta/formato";
import { listarCuentasAbiertas } from "@/features/pago-cierre/cuentas";
import { obtenerCuadreDia } from "@/features/cuadre-caja/cuadre";
import { CuadreDelDia } from "@/features/cuadre-caja/cuadre-dia";

const soles = (centimos: number) => formatearPrecio(centimos / 100);

// US-106: el dueño y el admin consultan cuentas y pagos (solo lectura). Cobrar y
// verificar es de caja; aquí solo se autoriza el cierre con excepción.
async function ListaCuentas() {
  const { restauranteId } = await requerirPanel("admin");
  const cuentas = await listarCuentasAbiertas(restauranteId, "/admin/cuentas");
  return cuentas.length === 0 ? (
    <div className="mt-6"><MensajeEstado tipo="vacio" titulo="No hay cuentas abiertas." /></div>
  ) : (
    <ul className="mt-6 grid gap-3">
      {cuentas.map((cuenta) => (
        <li key={cuenta.href}>
          <Link href={cuenta.href} data-tour={cuenta.porVerificar > 0 ? "cuenta-yape" : undefined} className="flex min-h-11 flex-wrap items-center justify-between gap-4 rounded-2xl border border-borde bg-superficie p-5 hover:border-marca">
            <span className="min-w-0 flex-1 break-words">
              <span className="block text-lg font-semibold">{cuenta.titulo}</span>
              <span className="text-sm text-texto-suave">{cuenta.detalle} · consumo {soles(cuenta.consumoCentimos)} · pagado {soles(cuenta.pagadoCentimos)}</span>
            </span>
            <span className="text-left sm:text-right">
              <span className="block text-xl font-bold tabular-nums" data-ayuda="saldo-cuenta">
                {cuenta.saldoCentimos > 0 ? `Saldo ${soles(cuenta.saldoCentimos)}` : "Pagada"}
              </span>
              {cuenta.porVerificar > 0 && <Insignia tono="aviso" data-ayuda="yape-por-verificar">{cuenta.porVerificar} Yape por verificar en caja</Insignia>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// US-167: el dueño y el admin ven el mismo «Cuadre del día» que caja (solo lectura + Toqui).
async function CuadreAdmin() {
  const { restauranteId } = await requerirPanel("admin");
  const cuadre = await obtenerCuadreDia(restauranteId).catch(() => null);
  return cuadre ? <div className="mt-6"><CuadreDelDia inicial={cuadre} /></div> : (
    <p role="status" className="mt-6 text-sm text-texto-suave">No se pudo calcular el cuadre del día. Intenta de nuevo más tarde.</p>
  );
}

export default function CuentasAdminPage() {
  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <h1 className="text-3xl font-bold" data-tour="pantalla-cuentas">Cuentas y pagos</h1>
      <p className="mt-2 text-texto-suave">
        Consulta las cuentas abiertas y sus pagos. Caja cobra y cierra; aquí solo se autoriza un cierre con excepción.
      </p>
      <Suspense fallback={<p role="status" aria-busy="true" className="mt-6">Cargando cuentas…</p>}>
        <ListaCuentas />
      </Suspense>
      <Suspense fallback={<p role="status" aria-busy="true" className="mt-6">Calculando el cuadre del día…</p>}>
        <CuadreAdmin />
      </Suspense>
    </main>
  );
}
