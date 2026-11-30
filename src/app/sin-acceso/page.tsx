import { Suspense } from "react";
import {
  BotonEnlace,
  EncabezadoPantalla,
  Tarjeta,
} from "@/components/ui";
import "../acceso.css";

// US-169: si entró con Google pero ningún restaurante lo invitó, se le dice qué hacer.
async function Subtitulo({ searchParams }: PageProps<"/sin-acceso">) {
  const { motivo } = await searchParams;
  return motivo === "sin-invitacion"
    ? <EncabezadoPantalla titulo="Sin acceso" subtitulo="Pide a tu restaurante que te invite con este correo." />
    : <EncabezadoPantalla titulo="Sin acceso" subtitulo="Tu cuenta no tiene permiso para abrir esta sección." />;
}

export default function SinAccesoPage(props: PageProps<"/sin-acceso">) {
  return (
    <main id="contenido-principal" className="acceso-denegado mx-auto flex min-h-dvh w-full max-w-lg flex-1 flex-col justify-center px-4 py-12 sm:px-6">
      <Tarjeta>
        <Suspense fallback={<EncabezadoPantalla titulo="Sin acceso" />}>
          <Subtitulo {...props} />
        </Suspense>

        <BotonEnlace
          href="/login"
          variante="primario"
          className="w-full"
        >
          Volver al inicio de sesión
        </BotonEnlace>
      </Tarjeta>
    </main>
  );
}
