// US-166: ¿se puede verificar con IA esta captura que subió el cliente? (lógica pura, sin base).
// Mismas reglas que firmarCaptura (US-102): del restaurante de la sesión, PENDING, sin eliminar y
// con menos de 24 h.

export const VIGENCIA_CAPTURA_MS = 24 * 60 * 60 * 1000;

export type FilaCapturaCliente = {
  restaurant_id: string;
  status: string;
  deleted_at: string | null;
  created_at: string;
};

export type EstadoCapturaCliente = "OK" | "PROHIBIDA" | "NO_DISPONIBLE";

export function estadoCapturaCliente(fila: FilaCapturaCliente | null, restauranteId: string, ahora: number): EstadoCapturaCliente {
  if (!fila) return "NO_DISPONIBLE";
  if (fila.restaurant_id !== restauranteId) return "PROHIBIDA";
  if (fila.status !== "PENDING" || fila.deleted_at !== null) return "NO_DISPONIBLE";
  const creada = Date.parse(fila.created_at);
  if (!Number.isFinite(creada) || creada + VIGENCIA_CAPTURA_MS <= ahora) return "NO_DISPONIBLE";
  return "OK";
}

/** Tipo real de la imagen guardada (el cliente sube JPEG o WebP ya procesados por US-102). */
export function tipoDeBytes(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") {
    return "image/webp";
  }
  return null;
}
