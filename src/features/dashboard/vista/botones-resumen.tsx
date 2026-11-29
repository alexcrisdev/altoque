"use client";

import { useFormStatus } from "react-dom";
import { Boton } from "@/components/ui";
import { abrirToqui } from "@/components/toqui/abrir";

// US-155: botones del resumen de IA.
export function BotonPreguntarToqui() {
  return (
    <Boton type="button" onClick={abrirToqui} aria-haspopup="dialog" data-ayuda="preguntar-toqui">
      Pregúntale a Toqui
    </Boton>
  );
}

export function BotonActualizarResumen() {
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" variante="transparente" cargando={pending} className="text-sm">
      {pending ? "Actualizando…" : "Actualizar resumen"}
    </Boton>
  );
}
