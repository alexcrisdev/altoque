"use client";

// US-155: período del Dashboard. Cada opción es un enlace (el período queda en la URL para
// compartirlo y volver). «Elegir fechas» abre un formulario con Desde y Hasta. Al tocar, el botón se
// marca al instante y el contenido muestra «Cargando…» (ver zona-periodo.tsx).
import Link from "next/link";
import { useState, type FormEvent, type MouseEvent } from "react";
import { Boton } from "@/components/ui";
import { MAX_DIAS_RANGO, type TipoPeriodo } from "../periodo-logica";
import { usePeriodo } from "./zona-periodo";

const ENLACES: readonly { valor: Exclude<TipoPeriodo, "rango">; texto: string; href: string }[] = [
  { valor: "hoy", texto: "Hoy", href: "/admin" },
  { valor: "7d", texto: "7 días", href: "/admin?periodo=7d" },
  { valor: "30d", texto: "30 días", href: "/admin?periodo=30d" },
];

export function SelectorPeriodo({ tipo, desde, hasta, hoy }: { tipo: TipoPeriodo | null; desde: string; hasta: string; hoy: string }) {
  const { destino, ir } = usePeriodo();
  const [fechasAbiertas, setFechasAbiertas] = useState(tipo === "rango" || tipo === null);
  const mostrarFechas = fechasAbiertas || tipo === "rango" || tipo === null;
  const marcado = destino ?? tipo; // el que se tocó, aunque los datos aún no lleguen

  function tocar(e: MouseEvent<HTMLAnchorElement>, href: string, valor: TipoPeriodo) {
    // Ctrl/Cmd/Shift o clic medio: comportamiento normal del enlace (abrir en otra pestaña).
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (valor !== tipo) ir(href, valor);
  }

  function verFechas(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const d = String(datos.get("desde") ?? "");
    const h = String(datos.get("hasta") ?? "");
    if (!d || !h) return;
    ir(`/admin?desde=${encodeURIComponent(d)}&hasta=${encodeURIComponent(h)}`, "rango");
  }

  return (
    <div className="grid gap-3">
      <nav aria-label="Elegir período" className="segmento segmento-periodo" data-tour="periodo" data-ayuda="periodo">
        {ENLACES.map((o) => (
          <Link key={o.valor} href={o.href} aria-current={marcado === o.valor ? "page" : undefined} scroll={false}
            onClick={(e) => tocar(e, o.href, o.valor)}>
            {o.valor === "hoy" && <span className="punto-vivo" aria-hidden="true" />}
            {o.texto}
            {o.valor === "hoy" && <span className="text-xs font-normal">· en vivo</span>}
          </Link>
        ))}
        <button type="button" aria-expanded={mostrarFechas} aria-controls="fechas-periodo"
          aria-current={marcado === "rango" ? "page" : undefined} onClick={() => setFechasAbiertas((v) => !v)}>
          Elegir fechas
        </button>
      </nav>
      {mostrarFechas && (
        <form id="fechas-periodo" action="/admin" method="get" onSubmit={verFechas} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-semibold">Desde
            <input type="date" name="desde" defaultValue={desde} max={hoy} required className="campo-fecha" />
          </label>
          <label className="grid gap-1 text-sm font-semibold">Hasta
            <input type="date" name="hasta" defaultValue={hasta} max={hoy} required className="campo-fecha" />
          </label>
          <Boton type="submit" variante="secundario">Ver</Boton>
          <p className="basis-full text-xs text-texto-suave">Hora de Lima. Máximo {MAX_DIAS_RANGO} días.</p>
        </form>
      )}
    </div>
  );
}
