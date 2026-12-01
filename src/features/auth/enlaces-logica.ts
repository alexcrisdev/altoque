// US-169: reglas puras de los enlaces de acceso (invitación y restablecer acceso) y de la
// contraseña nueva. Sin "@/": la importan las pruebas unitarias.

export type TipoEnlace = "invite" | "recovery";

// Cuánto dura un enlace. Debe coincidir con Supabase → Auth → Providers → Email →
// «Email OTP Expiration» (3600 s por defecto, igual que supabase/config.toml).
export const VIGENCIA_ENLACE_HORAS = 1;

export function textoVigencia(horas = VIGENCIA_ENLACE_HORAS): string {
  return horas === 1 ? "Vence en 1 hora" : `Vence en ${horas} horas`;
}

export function leerTipoEnlace(valor: unknown): TipoEnlace | null {
  return valor === "invite" || valor === "recovery" ? valor : null;
}

// El token de Supabase es un hash hexadecimal; cualquier otra cosa se rechaza sin llamar a Auth.
const TOKEN_VALIDO = /^[A-Za-z0-9_-]{20,200}$/;
export function leerTokenEnlace(valor: unknown): string | null {
  return typeof valor === "string" && TOKEN_VALIDO.test(valor) ? valor : null;
}

// Origen de la app desde las cabeceras de la petición (así el enlace apunta al mismo sitio
// donde está el dueño: producción, vista previa o local). Si algo no cuadra, usa el respaldo.
const HOST_VALIDO = /^[A-Za-z0-9.-]+(:\d{1,5})?$/;
export function origenApp(host: string | null, protocolo: string | null, respaldo: string): string {
  const limpio = host?.split(",")[0].trim() ?? "";
  if (!HOST_VALIDO.test(limpio)) return respaldo.replace(/\/$/, "");
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(limpio);
  const proto = protocolo?.split(",")[0].trim();
  return `${proto === "http" || proto === "https" ? proto : local ? "http" : "https"}://${limpio}`;
}

// El enlace lleva a una pantalla de la app que pide tocar «Continuar» antes de usar el token:
// los antivirus y las vistas previas de chats que abren enlaces no lo gastan.
export function armarEnlace(origen: string, tokenHash: string, tipo: TipoEnlace): string {
  const url = new URL("/auth/confirmar", origen);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", tipo);
  return url.toString();
}

export const CONTRASENA_MIN = 8;
export const CONTRASENA_MAX = 72; // límite de Supabase Auth (bcrypt)

export function validarContrasenaNueva(clave: string, repetida: string): string | null {
  if (clave.length < CONTRASENA_MIN) return `La contraseña debe tener al menos ${CONTRASENA_MIN} caracteres.`;
  if (clave.length > CONTRASENA_MAX) return `La contraseña puede tener hasta ${CONTRASENA_MAX} caracteres.`;
  if (clave.trim().length === 0) return "La contraseña no puede ser solo espacios.";
  if (clave !== repetida) return "Las dos contraseñas no coinciden.";
  return null;
}

// Solo quien acaba de entrar con un enlace (invitación o restablecer) crea su contraseña sin
// escribir la anterior. Supabase marca esa sesión con el método «otp» en el token (amr).
export const VENTANA_CREAR_CONTRASENA_MS = 60 * 60 * 1000;
type EntradaAmr = string | { method?: string; timestamp?: number };
const METODOS_ENLACE = new Set(["otp", "invite", "recovery", "magiclink"]);

// Sin la hora de entrada (amr como texto o sin `timestamp`) NO vale: si no, la ventana de 1 hora
// no vencería nunca. No se usa `iat` como respaldo: cambia cada vez que se refresca el token.
export function entroConEnlace(amr: readonly EntradaAmr[] | undefined, ahora = Date.now()): boolean {
  return (amr ?? []).some((entrada) => {
    if (typeof entrada === "string") return false;
    if (!entrada?.method || !METODOS_ENLACE.has(entrada.method)) return false;
    if (typeof entrada.timestamp !== "number" || !Number.isFinite(entrada.timestamp)) return false;
    const transcurrido = ahora - entrada.timestamp * 1000;
    return transcurrido >= 0 && transcurrido <= VENTANA_CREAR_CONTRASENA_MS;
  });
}
