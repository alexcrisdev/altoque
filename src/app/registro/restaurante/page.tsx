import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EncabezadoPantalla, MensajeEstado, Tarjeta } from "@/components/ui";
import { Marca } from "@/components/marca";
import { prepararRegistro } from "@/features/registro/consultas";
import { FormularioRestaurante } from "./formulario-restaurante";
import "../../acceso.css";

export const metadata: Metadata = { title: "Datos de tu restaurante · AlToque" };

// US-169 (Fase 2): segundo paso del registro. Solo con sesión y si la cuenta aún no tiene restaurante.
async function Contenido() {
  const estado = await prepararRegistro();
  if (estado.irA !== null) redirect(estado.irA);
  return (
    <>
      <EncabezadoPantalla titulo="Datos de tu restaurante" subtitulo={estado.correo ? `Serás el dueño con ${estado.correo}.` : undefined} />
      <FormularioRestaurante nombrePersona={estado.nombre} />
    </>
  );
}

export default function RegistroRestaurantePage() {
  return (
    <main id="contenido-principal" className="acceso-equipo mx-auto grid min-h-dvh w-full max-w-md content-center gap-6 px-5 py-8">
      <Marca />
      <Tarjeta relleno="destacado" className="w-full">
        <Suspense fallback={<MensajeEstado tipo="cargando" titulo="Cargando…" />}>
          <Contenido />
        </Suspense>
      </Tarjeta>
    </main>
  );
}
