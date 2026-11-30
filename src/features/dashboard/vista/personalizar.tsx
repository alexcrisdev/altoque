"use client";

// US-155 (Dashboard personalizable): «⚙ Personalizar». Vistas rápidas, casillas para mostrar u ocultar
// y botones ↑ ↓ para ordenar (teclado y táctil, sin arrastrar). Nada cambia hasta «Guardar».
import { useEffect, useRef, useState, useTransition } from "react";
import { Boton, PanelLateral } from "@/components/ui";
import { guardarTarjetasAction } from "../preferencias-actions";
import { COMPLETO, IDS_TARJETAS, tarjeta, VISTAS_RAPIDAS, vistaDe, type IdTarjeta } from "../tarjetas";

type Fila = { id: IdTarjeta; visible: boolean };

/** Elegidas (en orden) y después las ocultas, en el orden del catálogo. */
function filasDe(elegidas: readonly IdTarjeta[]): Fila[] {
  return [
    ...elegidas.map((id) => ({ id, visible: true })),
    ...IDS_TARJETAS.filter((id) => !elegidas.includes(id)).map((id) => ({ id, visible: false })),
  ];
}

export function PersonalizarDashboard({ tarjetas, enHoy }: { tarjetas: readonly IdTarjeta[]; enHoy: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [filas, setFilas] = useState<Fila[]>(() => filasDe(tarjetas));
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [guardando, iniciar] = useTransition();
  const foco = useRef<string | null>(null); // botón ↑/↓ que debe conservar el foco tras mover

  useEffect(() => {
    if (!foco.current) return;
    document.querySelector<HTMLButtonElement>(`[data-mover="${foco.current}"]`)?.focus();
    foco.current = null;
  }, [filas]);

  const elegidas = filas.filter((f) => f.visible).map((f) => f.id);
  const vistaActual = vistaDe(elegidas);

  function abrir() {
    setFilas(filasDe(tarjetas)); // siempre parte de lo guardado
    setAviso(null);
    setAbierto(true);
  }

  function mover(i: number, paso: -1 | 1) {
    const j = i + paso;
    if (j < 0 || j >= filas.length) return;
    const nuevas = [...filas];
    [nuevas[i], nuevas[j]] = [nuevas[j], nuevas[i]];
    // Si el botón queda deshabilitado en el borde, el foco pasa al otro.
    const destinoBorde = (paso === -1 && j === 0) || (paso === 1 && j === filas.length - 1);
    foco.current = `${filas[i].id}:${destinoBorde ? (paso === -1 ? "bajar" : "subir") : paso === -1 ? "subir" : "bajar"}`;
    setFilas(nuevas);
    setAviso(null);
  }

  function guardar() {
    if (elegidas.length === 0) { setAviso({ tipo: "error", texto: "Elige al menos una tarjeta." }); return; }
    iniciar(async () => {
      const r = await guardarTarjetasAction(elegidas);
      setAviso({ tipo: r.ok ? "ok" : "error", texto: r.ok ? "Guardado." : r.mensaje });
    });
  }

  return (
    <>
      <Boton type="button" variante="secundario" onClick={abrir} aria-haspopup="dialog" data-tour="personalizar" data-ayuda="personalizar">
        <span aria-hidden="true">⚙</span> Personalizar
      </Boton>
      <PanelLateral abierto={abierto} cerrar={() => setAbierto(false)} titulo="Personalizar mi Dashboard" hojaEnMovil
        pie={
          <div className="grid gap-2">
            <div className="flex flex-wrap gap-2">
              <Boton type="button" onClick={guardar} cargando={guardando} data-tour="guardar-tarjetas">{guardando ? "Guardando…" : "Guardar"}</Boton>
              <Boton type="button" variante="secundario" onClick={() => { setFilas(filasDe(COMPLETO)); setAviso(null); }}>Restablecer</Boton>
            </div>
            <p role="status" className={`min-h-5 text-sm ${aviso?.tipo === "error" ? "text-peligro-texto" : "text-exito-texto"}`}>
              {aviso?.texto ?? ""}
            </p>
          </div>
        }>
        <div className="grid gap-4">
          <section aria-labelledby="titulo-vistas" data-tour="vistas-rapidas" data-ayuda="vistas-rapidas">
            <h3 id="titulo-vistas" className="mb-2 text-sm font-semibold">Vistas rápidas</h3>
            <div className="vistas-rapidas">
              {VISTAS_RAPIDAS.map((v) => (
                <button key={v.id} type="button" aria-pressed={vistaActual === v.id} onClick={() => { setFilas(filasDe(v.tarjetas)); setAviso(null); }}>
                  {v.nombre}
                </button>
              ))}
            </div>
          </section>
          <section aria-labelledby="titulo-tarjetas" data-tour="lista-tarjetas">
            <h3 id="titulo-tarjetas" className="text-sm font-semibold">Tarjetas</h3>
            <p className="text-sm text-texto-suave">Marca las que quieres ver y ordénalas con ↑ ↓. Nada cambia hasta que tocas «Guardar».</p>
            <ol className="lista-personalizar mt-2">
              {filas.map((f, i) => {
                const t = tarjeta(f.id);
                return (
                  <li key={f.id}>
                    <label>
                      <input type="checkbox" checked={f.visible} onChange={(e) => {
                        const visible = e.target.checked;
                        setFilas((actual) => actual.map((x) => (x.id === f.id ? { ...x, visible } : x)));
                        setAviso(null);
                      }} />
                      <span className="min-w-0">
                        <span className="block font-semibold">{t.nombre}</span>
                        <span className="block text-sm text-texto-suave">
                          {t.descripcion}
                          {t.soloHoy && <span className="font-semibold text-aviso-texto"> Solo en Hoy{enHoy ? "" : ": en este período no se ve"}.</span>}
                        </span>
                      </span>
                    </label>
                    <button type="button" className="mover-tarjeta" aria-label={`Subir ${t.nombre}`} data-mover={`${f.id}:subir`}
                      disabled={i === 0} onClick={() => mover(i, -1)}><span aria-hidden="true">↑</span></button>
                    <button type="button" className="mover-tarjeta" aria-label={`Bajar ${t.nombre}`} data-mover={`${f.id}:bajar`}
                      disabled={i === filas.length - 1} onClick={() => mover(i, 1)}><span aria-hidden="true">↓</span></button>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </PanelLateral>
    </>
  );
}
