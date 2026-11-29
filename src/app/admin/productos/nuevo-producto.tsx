"use client";

// US-157: «+ Nuevo producto» abre el formulario real (con ✨ Autocompletar, US-156) en un panel lateral.
import { useState } from "react";
import { Boton, PanelLateral } from "@/components/ui";
import type { CategoriaAdmin } from "@/features/carta/admin-productos";
import { FormularioProducto } from "./formulario-producto";

export function NuevoProducto({ categorias }: { categorias: CategoriaAdmin[] }) {
  const [abierto, setAbierto] = useState(false);
  const [vez, setVez] = useState(0); // otra key = formulario limpio cada vez que se abre
  return (
    <>
      <Boton aria-haspopup="dialog" data-tour="nuevo-producto" disabled={categorias.length === 0}
        onClick={() => { setVez((n) => n + 1); setAbierto(true); }}>
        + Nuevo producto
      </Boton>
      <PanelLateral abierto={abierto} cerrar={() => setAbierto(false)} titulo="Nuevo producto">
        <FormularioProducto key={vez} categorias={categorias} />
      </PanelLateral>
    </>
  );
}
