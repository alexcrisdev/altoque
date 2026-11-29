"use client";

// US-157: panel lateral de una ruta interceptada (detalle de pedido). Cerrar = volver atrás en el
// historial, así el botón «atrás» del navegador también lo cierra.
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { PanelLateral } from "@/components/ui";

export function PanelRuta({ titulo, ruta, children }: { titulo: string; ruta: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <PanelLateral abierto titulo={titulo} cerrar={() => {
      // Si el panel se cerró porque ya se navegó a otra pantalla, no se vuelve atrás otra vez.
      if (window.location.pathname === ruta) router.back();
    }}>
      {children}
    </PanelLateral>
  );
}
