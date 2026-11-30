import type { Metadata } from "next";
import { Suspense } from "react";
import { Boton, BotonEnlace, EncabezadoPantalla, MensajeEstado, Tarjeta } from "@/components/ui";
import { confirmarEnlaceAction } from "@/features/auth/cuenta-actions";
import { leerTipoEnlace, leerTokenEnlace } from "@/features/auth/enlaces-logica";
import { Marca } from "@/components/marca";
import "../../acceso.css";

// US-169: el enlace no entra solo. Pide tocar «Continuar» (un formulario POST): así los
// antivirus de correo y las vistas previas de WhatsApp, que abren los enlaces, no gastan el
// token de un solo uso. Sin referrer: el token no viaja a otros sitios.
export const metadata: Metadata = {
  title: "Activar acceso · AlToque",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

async function Confirmar({ searchParams }: PageProps<"/auth/confirmar">) {
  const parametros = await searchParams;
  const tokenHash = leerTokenEnlace(parametros.token_hash);
  const tipo = leerTipoEnlace(parametros.type);

  if (parametros.error || !tokenHash || !tipo) {
    return (
      <>
        <EncabezadoPantalla titulo="Este enlace ya no sirve" subtitulo="Venció o ya se usó. Cada enlace sirve una sola vez." />
        <MensajeEstado tipo="error" titulo="Pide a tu restaurante un enlace nuevo." />
        <BotonEnlace href="/login" variante="secundario" className="mt-6 w-full">Ir a iniciar sesión</BotonEnlace>
      </>
    );
  }

  return (
    <>
      <EncabezadoPantalla
        titulo={tipo === "invite" ? "Te invitaron a AlToque" : "Crea una contraseña nueva"}
        subtitulo={tipo === "invite" ? "Toca «Continuar» para crear tu contraseña y entrar a tu panel." : "Toca «Continuar» para crear tu contraseña nueva."}
      />
      <form action={confirmarEnlaceAction} className="mt-2 grid gap-4">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={tipo} />
        <Boton type="submit" variante="primario" tamano="lg" className="w-full">Continuar</Boton>
      </form>
      <p className="mt-6 border-t border-borde pt-5 text-sm text-texto-suave">Si no esperabas este enlace, ciérralo: no pasa nada.</p>
    </>
  );
}

export default function ConfirmarPage(props: PageProps<"/auth/confirmar">) {
  return (
    <main id="contenido-principal" className="acceso-equipo mx-auto grid min-h-dvh w-full max-w-md content-center gap-6 px-5 py-8">
      <Marca />
      <Tarjeta relleno="destacado" className="w-full">
        <Suspense fallback={<MensajeEstado tipo="cargando" titulo="Cargando…" />}>
          <Confirmar {...props} />
        </Suspense>
      </Tarjeta>
    </main>
  );
}
