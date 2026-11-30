import { Suspense } from "react";
import {
  Boton,
  EncabezadoPantalla,
  MensajeEstado,
  Tarjeta,
} from "@/components/ui";
import { iniciarSesion } from "@/features/auth/actions";
import { CampoContrasena } from "@/features/auth/campo-contrasena";
import { BotonGoogle } from "@/features/auth/boton-google";
import { googleActivo } from "@/features/auth/google-logica";
import { Marca } from "@/components/marca";
import Link from "next/link";
import Image from "next/image";
import mesaPeruana from "../../../public/images/mesa-peruana.webp";
import "../acceso.css";

async function LoginForm({
  searchParams,
}: PageProps<"/login">) {
  const { error } = await searchParams;

  return (
    <main id="contenido-principal" className="acceso-equipo mx-auto grid min-h-dvh w-full max-w-6xl content-center items-center gap-8 px-5 py-8 sm:px-8 lg:grid-cols-2 lg:gap-16">
      <section className="lg:py-12">
        <Link href="/" aria-label="AlToque · Inicio" className="inline-flex rounded-lg"><Marca /></Link>
        <div className="mt-10 hidden lg:block">
          <p className="font-semibold text-exito-texto">Un equipo conectado.</p>
          <h2 className="mt-3 text-5xl font-bold leading-tight tracking-tight">Cada mesa cuenta.<br />Cada detalle también.</h2>
          <p className="mt-6 max-w-sm text-lg text-texto-suave">Coordina la sala, la cocina y los cobros para que cada pedido llegue a buen puerto.</p>
          <div className="mt-10 flex gap-3 text-sm font-medium text-texto-suave"><span>Sala</span><span aria-hidden="true">/</span><span>Cocina</span><span aria-hidden="true">/</span><span>Caja</span></div>
          <Image src={mesaPeruana} alt="" sizes="(min-width: 1024px) 460px, 1px" className="mt-5 aspect-[5/2] w-full rounded-xl object-cover" />
        </div>
      </section>
      <Tarjeta relleno="destacado" className="mov-acceso acceso-formulario w-full">
        <EncabezadoPantalla
          titulo="Iniciar sesión en AlToque"
          subtitulo="Acceso para el equipo del restaurante."
        />

        {error && (
          <MensajeEstado
            tipo="error"
            titulo={error === "google" ? "No se pudo entrar con Google. Inténtalo otra vez." : "Correo o contraseña incorrectos."}
          />
        )}

        {/* US-169: «Continuar con Google» (solo con NEXT_PUBLIC_GOOGLE_LOGIN=1). */}
        {googleActivo(process.env.NEXT_PUBLIC_GOOGLE_LOGIN) && (
          <div className="mt-6 grid gap-4">
            <BotonGoogle origen="login" />
            <p className="flex items-center gap-3 text-sm text-texto-suave before:h-px before:flex-1 before:bg-borde after:h-px after:flex-1 after:bg-borde">o con tu correo</p>
          </div>
        )}

        <form
          action={iniciarSesion}
          className="mt-6 grid gap-4"
        >
          <label htmlFor="login-email" className="grid gap-2 text-sm font-medium">
            Correo

            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              required
              className="min-h-11 w-full rounded-xl border border-borde bg-superficie px-3 py-2 text-base text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca"
            />
          </label>

          <div className="grid gap-2 text-sm font-medium">
            <label htmlFor="login-password">Contraseña</label>
            <CampoContrasena />
          </div>

          <Boton
            type="submit"
            variante="primario"
            tamano="lg"
            className="w-full"
          >
            Entrar
          </Boton>
        </form>
        <div className="mt-6 grid gap-2 border-t border-borde pt-5 text-sm text-texto-suave">
          <p>¿Eres nuevo? <Link href="/registro" className="font-semibold text-marca-hover underline underline-offset-2">Crea tu restaurante</Link></p>
          <p>¿Trabajas en un restaurante? Pide a tu administrador que te invite.</p>
        </div>
      </Tarjeta>
    </main>
  );
}

export default function LoginPage(
  props: PageProps<"/login">,
) {
  return (
    <Suspense
      fallback={
        <main id="contenido-principal" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 sm:px-6">
          <MensajeEstado
            tipo="cargando"
            titulo="Cargando…"
          />
        </main>
      }
    >
      <LoginForm {...props} />
    </Suspense>
  );
}
