"use client";

import { useId, useRef, useState } from "react";
import { Boton } from "@/components/ui";

// US-169: el enlace es una credencial. Se muestra UNA vez (al cerrar el panel desaparece) con
// «Copiar» y el aviso de con quién compartirlo. No va a la URL ni se guarda en el navegador.
export function EnlaceGenerado({ enlace, vigencia }: { enlace: string; vigencia: string }) {
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);
  const [copiado, setCopiado] = useState<"si" | "manual" | null>(null);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado("si");
    } catch {
      // Sin permiso de portapapeles: se selecciona para copiarlo a mano.
      campo.current?.select();
      setCopiado("manual");
    }
  }

  return (
    <div className="enlace-generado grid gap-3" data-ayuda="enlace-equipo">
      <label htmlFor={id} className="text-sm font-semibold">Enlace de acceso</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          ref={campo}
          id={id}
          readOnly
          value={enlace}
          onFocus={(e) => e.currentTarget.select()}
          spellCheck={false}
          autoComplete="off"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-borde bg-superficie-suave px-3 font-mono text-sm"
        />
        <Boton type="button" onClick={copiar} className="shrink-0">Copiar</Boton>
      </div>
      <p className="rounded-xl border border-aviso-borde bg-aviso-fondo text-aviso-texto px-3 py-2 text-sm">
        <strong>Compártelo solo con esa persona. {vigencia}.</strong> Sirve una sola vez: con él crea su contraseña y entra a su panel.
      </p>
      <p role="status" className="text-sm text-exito-texto">
        {copiado === "si" ? "Enlace copiado." : copiado === "manual" ? "Selecciónalo y cópialo (Ctrl+C o mantén presionado)." : ""}
      </p>
    </div>
  );
}
