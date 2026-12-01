import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { EncabezadoPantalla, MensajeEstado, Tarjeta } from "@/components/ui";
import { Marca } from "@/components/marca";
import { BotonGoogle } from "@/features/auth/boton-google";
import { googleActivo } from "@/features/auth/google-logica";
import "../acceso.css";

export const metadata: Metadata = { title: "Crea tu restaurante · AlToque" };

// US-169 (Fase 2): registro del dueño, SOLO con Google (decisión de Alexander: Google comprueba que
// el correo es de la persona; con correo y contraseña dependería del correo de prueba de Supabase).
// El personal no se registra aquí: entra con la invitación que le da su restaurante.
async function Aviso({ searchParams }: PageProps<"/registro">) {
  const { error } = await searchParams;
  return error === "google" ? <MensajeEstado tipo="error" titulo="No se pudo entrar con Google. Inténtalo otra vez." /> : null;
}

export default function RegistroPage(props: PageProps<"/registro">) {
  const activo = googleActivo(process.env.NEXT_PUBLIC_GOOGLE_LOGIN);
  return (
    <main id="contenido-principal" className="acceso-equipo mx-auto grid min-h-dvh w-full max-w-md content-center gap-6 px-5 py-8">
      <Link href="/" aria-label="AlToque · Inicio" className="inline-flex justify-self-start rounded-lg"><Marca /></Link>
      <Tarjeta relleno="destacado" className="grid w-full gap-5">
        <EncabezadoPantalla
          titulo="Crea tu restaurante"
          subtitulo="Entra con tu cuenta de Google y escribe el nombre de tu restaurante. En un minuto estás en tu panel."
        />
        <Suspense fallback={null}><Aviso {...props} /></Suspense>
        {activo ? (
          <BotonGoogle origen="registro" />
        ) : (
          <Tarjeta tono="info" relleno="compacto" role="status">
            <p className="font-semibold">El registro con Google aún no está activo.</p>
            <p className="text-sm">Mientras tanto, pide tu cuenta al equipo de AlToque.</p>
          </Tarjeta>
        )}
        <ul className="grid gap-1 text-sm text-texto-suave">
          <li>✓ Tu restaurante nace con las 10 categorías de la carta listas.</li>
          <li>✓ Tú invitas a tu personal (mesero, cocina, caja) desde «Mi restaurante → Equipo».</li>
        </ul>
        <p className="border-t border-borde pt-4 text-sm text-texto-suave">
          ¿Ya tienes cuenta? <Link href="/login" className="font-semibold text-marca-hover underline underline-offset-2">Inicia sesión</Link>
        </p>
      </Tarjeta>
    </main>
  );
}
