"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { origenApp } from "./enlaces-logica";
import { googleActivo, RUTA_REGISTRO_RESTAURANTE } from "./google-logica";

// US-169 (Fase 3): «Continuar con Google». El servidor pide a Supabase la dirección de Google (flujo
// PKCE: el verificador queda en una cookie) y redirige allá. Google vuelve a /auth/callback, donde el
// servidor cambia el código por la sesión. Desde /registro se vuelve a «Crear mi restaurante».
export async function continuarConGoogleAction(formData: FormData) {
  if (!googleActivo(process.env.NEXT_PUBLIC_GOOGLE_LOGIN)) redirect("/login");
  const desdeRegistro = formData.get("origen") === "registro";
  const h = await headers();
  const origen = origenApp(h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"), process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
  const vuelta = new URL("/auth/callback", origen);
  if (desdeRegistro) vuelta.searchParams.set("next", RUTA_REGISTRO_RESTAURANTE);

  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: vuelta.toString() },
  });
  if (error || !data.url) redirect(desdeRegistro ? "/registro?error=google" : "/login?error=google");
  redirect(data.url);
}
