import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { BotonEnlace, EncabezadoPantalla, MensajeEstado, Tarjeta } from "@/components/ui";
import { Marca } from "@/components/marca";
import { entroConEnlace } from "@/features/auth/enlaces-logica";
import { crearClienteServidor } from "@/lib/supabase/server";
import { FormularioContrasena } from "./formulario-contrasena";
import "../../acceso.css";

export const metadata: Metadata = {
  title: "Crear contraseña · AlToque",
  robots: { index: false, follow: false },
};

// US-169: después de abrir su enlace, la persona crea su contraseña (mínimo 8 caracteres) y
// entra a su panel. Solo con una sesión recién abierta por un enlace de invitación o de
// restablecer acceso.
async function CrearContrasena() {
  await connection(); // depende de la sesión y de la hora: solo en cada petición
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims || !entroConEnlace(claims.amr)) {
    return (
      <>
        <EncabezadoPantalla titulo="Abre tu enlace primero" subtitulo="Para crear tu contraseña usa el enlace que te dio tu restaurante. Si venció, pide uno nuevo." />
        <BotonEnlace href="/login" variante="secundario" className="w-full">Ir a iniciar sesión</BotonEnlace>
      </>
    );
  }
  return (
    <>
      <EncabezadoPantalla titulo="Crea tu contraseña" subtitulo={claims.email ? `Para entrar con ${claims.email}.` : undefined} />
      <FormularioContrasena />
    </>
  );
}

export default function CrearContrasenaPage() {
  return (
    <main id="contenido-principal" className="acceso-equipo mx-auto grid min-h-dvh w-full max-w-md content-center gap-6 px-5 py-8">
      <Marca />
      <Tarjeta relleno="destacado" className="w-full">
        <Suspense fallback={<MensajeEstado tipo="cargando" titulo="Cargando…" />}>
          <CrearContrasena />
        </Suspense>
      </Tarjeta>
    </main>
  );
}
