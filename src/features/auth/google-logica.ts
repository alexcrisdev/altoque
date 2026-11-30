// US-169 (Fase 3): reglas puras de «Continuar con Google». Sin "@/" (las importan las pruebas).
import { panelDeRuta, puedeEntrar, rutaInicial, type Rol } from "./permisos";

/** El botón solo aparece si NEXT_PUBLIC_GOOGLE_LOGIN=1 (así no rompe la demo mientras Google no esté configurado). */
export function googleActivo(valor: string | undefined): boolean {
  return valor === "1";
}

export const RUTA_REGISTRO_RESTAURANTE = "/registro/restaurante";
export const RUTA_SIN_INVITACION = "/sin-acceso?motivo=sin-invitacion";

/**
 * «next» solo puede ser una ruta INTERNA (empieza con una sola «/»). Nada de «//otro-sitio»,
 * «/\otro-sitio», «https://…» ni caracteres de control: así no hay redirecciones abiertas.
 */
export function siguienteSeguro(valor: unknown): string | null {
  if (typeof valor !== "string" || valor.length === 0 || valor.length > 200) return null;
  if (!valor.startsWith("/") || valor.startsWith("//") || valor.startsWith("/\\")) return null;
  if (/[\u0000-\u001f\u007f\\]/.test(valor) || /^\/[^/?#]*:/.test(valor)) return null;
  try {
    const url = new URL(valor, "http://altoque.local");
    if (url.origin !== "http://altoque.local") return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/**
 * Adónde va alguien después de entrar con Google:
 * - con roles → su panel (o «next» si es una ruta de un panel al que puede entrar);
 * - sin roles y viene de /registro → a crear su restaurante;
 * - sin roles → /sin-acceso con «Pide a tu restaurante que te invite con este correo».
 */
export function destinoTrasGoogle(roles: readonly Rol[], siguiente: string | null): string {
  if (roles.length > 0) {
    const panel = siguiente ? panelDeRuta(siguiente.split("?")[0]) : null;
    return panel && puedeEntrar(roles, panel) ? siguiente! : rutaInicial(roles);
  }
  return siguiente === RUTA_REGISTRO_RESTAURANTE ? RUTA_REGISTRO_RESTAURANTE : RUTA_SIN_INVITACION;
}
