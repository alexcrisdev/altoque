"use client";

// US-157: panel lateral con <dialog> nativo (nuevo/editar producto, detalle de un pedido).
// showModal atrapa el foco, Escape cierra y el foco vuelve solo a quien lo abrió.
// En celular ocupa toda la pantalla. Los estilos están en globals.css (.panel-lateral).
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useCerrarDialogoAlOcultar } from "../../lib/cerrar-dialogo-al-ocultar";
import { Boton } from "./boton";

export type PanelLateralProps = {
  abierto: boolean;
  cerrar: () => void;
  titulo: string;
  children: ReactNode;
  pie?: ReactNode;
  /** US-155: en celular (< 640 px) se abre como hoja desde abajo en vez de pantalla completa. */
  hojaEnMovil?: boolean;
};

export function PanelLateral({ abierto, cerrar, titulo, children, pie, hojaEnMovil = false }: PanelLateralProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useCerrarDialogoAlOcultar(ref); // US-127: no dejar la página nueva inerte al navegar
  const idTitulo = useId();
  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (abierto && !dialogo.open) dialogo.showModal();
    if (!abierto && dialogo.open) dialogo.close();
  }, [abierto]);
  return (
    <dialog
      ref={ref}
      className="panel-lateral"
      data-hoja-movil={hojaEnMovil || undefined}
      aria-labelledby={idTitulo}
      onClose={cerrar}
      onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
    >
      <header className="flex items-center justify-between gap-3 border-b border-borde px-4 py-2">
        <h2 id={idTitulo} className="min-w-0 break-words text-lg font-bold">{titulo}</h2>
        <Boton variante="transparente" tamano="icono" onClick={() => ref.current?.close()} aria-label="Cerrar panel" className="text-xl text-texto">
          <span aria-hidden="true">✕</span>
        </Boton>
      </header>
      <div className="panel-lateral-cuerpo">{abierto && children}</div>
      {pie && <footer className="border-t border-borde px-4 py-3">{pie}</footer>}
    </dialog>
  );
}
