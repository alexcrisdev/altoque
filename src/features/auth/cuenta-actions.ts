"use server";

import { redirect } from "next/navigation";
import { crearClienteServidor } from "@/lib/supabase/server";
import { rutaInicial, type Rol } from "./permisos";
import { entroConEnlace, leerTipoEnlace, leerTokenEnlace, validarContrasenaNueva } from "./enlaces-logica";

// US-169: la persona invitada (o a quien le restablecieron el acceso) abre su enlace, toca
// «Continuar» y el servidor verifica el token con Supabase (verifyOtp). Si es válido, Supabase
// deja la sesión en cookies y la persona crea su contraseña.
export async function confirmarEnlaceAction(formData: FormData) {
  const tokenHash = leerTokenEnlace(formData.get("token_hash"));
  const tipo = leerTipoEnlace(formData.get("type"));
  if (!tokenHash || !tipo) redirect("/auth/confirmar?error=enlace");
  const supabase = await crearClienteServidor();
  const { error } = await supabase.auth.verifyOtp({ type: tipo, token_hash: tokenHash });
  // Sin el token en la URL de error: la página solo dice que el enlace no sirve.
  if (error) redirect("/auth/confirmar?error=enlace");
  redirect("/cuenta/crear-contrasena");
}

export type EstadoContrasena = { error: string | null };

export async function crearContrasenaAction(_anterior: EstadoContrasena, formData: FormData): Promise<EstadoContrasena> {
  const clave = String(formData.get("password") ?? "");
  const repetida = String(formData.get("password2") ?? "");
  const problema = validarContrasenaNueva(clave, repetida);
  if (problema) return { error: problema };

  const supabase = await crearClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login");
  // Solo quien acaba de entrar con un enlace cambia la contraseña sin escribir la anterior.
  if (!entroConEnlace(claims.claims.amr)) return { error: "Este enlace ya venció. Pide uno nuevo a tu restaurante." };

  const { data: actualizado, error } = await supabase.auth.updateUser({ password: clave });
  if (error || !actualizado.user) {
    if (error?.code === "same_password") return { error: "Usa una contraseña distinta a la anterior." };
    if (error?.code === "weak_password") return { error: "Esa contraseña es muy fácil de adivinar. Prueba con otra más larga." };
    return { error: "No se pudo guardar la contraseña. Inténtalo otra vez." };
  }

  const { data } = await supabase
    .from("staff_memberships")
    .select("roles(code)")
    .eq("user_id", actualizado.user.id)
    .eq("active", true);
  const roles = (data ?? []).flatMap((m) => {
    const relacion = m.roles as unknown as { code: Rol } | { code: Rol }[] | null;
    return Array.isArray(relacion) ? relacion.map((r) => r.code) : relacion ? [relacion.code] : [];
  });
  redirect(rutaInicial(roles));
}
