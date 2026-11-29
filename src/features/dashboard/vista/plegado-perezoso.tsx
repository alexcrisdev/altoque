"use client";

import { useState, type ReactNode } from "react";

// US-155: sección plegada que monta su contenido recién la primera vez que se abre (el mapa de
// calor consulta la base al montarse: así no se consulta si nadie lo abre).
export function PlegadoPerezoso({ titulo, children, "data-ayuda": ayuda }: { titulo: string; children: ReactNode; "data-ayuda"?: string }) {
  const [visto, setVisto] = useState(false);
  return (
    <details className="ayuda-discreta actividad-desplegable" data-ayuda={ayuda}
      onToggle={(e) => { if (e.currentTarget.open) setVisto(true); }}>
      <summary className="min-h-11 py-2 font-semibold text-marca">{titulo}</summary>
      <div className="space-y-4 pb-2">{visto && children}</div>
    </details>
  );
}
