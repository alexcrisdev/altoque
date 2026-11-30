import "server-only";
import { crearClienteAdmin } from "../../../lib/supabase/admin";
import { crearClienteServidor } from "../../../lib/supabase/server";
import { titularBilletera } from "../../pago-cierre/capturas";
import { obtenerCuentaMesa, obtenerCuentaParaLlevar } from "../../pago-cierre/cuentas";
import type { CuentaACobrar } from "../../pago-cierre/pago-logica";
import type { FilaCapturaCliente } from "./captura-cliente-logica";

// US-166: consultas FIJAS (sin SQL de la IA), siempre filtradas por el restaurante de la sesión.
// Usan la sesión del usuario: RLS solo deja ver pagos y cuentas de su restaurante.

/** Saldo de una cuenta abierta del restaurante, o null si la cuenta no es de ese restaurante o ya cerró. */
export async function saldoDeCuenta(restauranteId: string, cuenta: CuentaACobrar): Promise<number | null> {
  if (cuenta.tipo === "MESA") {
    const mesa = await obtenerCuentaMesa(restauranteId, cuenta.id);
    return mesa && !mesa.cerrada ? mesa.saldoCentimos : null;
  }
  const pedido = await obtenerCuentaParaLlevar(restauranteId, cuenta.id);
  return pedido && !pedido.cierre ? pedido.saldoCentimos : null;
}

/** Un Yape «Por verificar» del restaurante (modo admin), o null si no existe o ya se verificó. */
export async function yapePendiente(restauranteId: string, pagoId: string): Promise<{ montoCentimos: number; referencia: string | null } | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("payments")
    .select("amount, reference")
    .eq("restaurant_id", restauranteId)
    .eq("id", pagoId)
    .eq("method", "YAPE")
    .eq("status", "PENDING")
    .maybeSingle();
  if (error) throw new Error("No se pudo consultar el pago.");
  if (!data) return null;
  return { montoCentimos: Math.round(Number(data.amount) * 100), referencia: (data.reference as string | null) ?? null };
}

/** ¿Ese n.º de operación ya está en OTRO pago Yape del restaurante? (no cuenta los rechazados). */
export async function operacionYaUsada(restauranteId: string, numeroOperacion: string, excluirPagoId?: string): Promise<boolean> {
  const supabase = await crearClienteServidor();
  let consulta = supabase
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restauranteId)
    .eq("method", "YAPE")
    .eq("reference", numeroOperacion)
    .neq("status", "FAILED");
  if (excluirPagoId) consulta = consulta.neq("id", excluirPagoId);
  const { count, error } = await consulta;
  if (error) throw new Error("No se pudo revisar el n.º de operación.");
  return (count ?? 0) > 0;
}

/** Titular del Yape del negocio (US-102), o null si no está guardado. */
export async function titularDelYape(restauranteId: string): Promise<string | null> {
  return titularBilletera(restauranteId);
}

// ── Capturas que sube el cliente (US-102) ──────────────────────────────────────────────

const BUCKET_CAPTURAS = "capturas-pago"; // bucket privado de US-102 (src/features/pago-cierre/capturas.ts)

export type CapturaCliente = FilaCapturaCliente & {
  id: string;
  storage_path: string;
  expected_amount: number | string;
  wallet: "YAPE" | "PLIN";
  duplicate: boolean;
};

/**
 * La captura por id, con el cliente admin (el bucket y la tabla son privados). Se trae SIN filtrar
 * por restaurante para poder distinguir «de otro restaurante» (prohibido) de «no existe»; quien
 * llama SIEMPRE revisa estadoCapturaCliente con el restaurante de la sesión antes de usarla.
 */
export async function capturaCliente(id: string): Promise<CapturaCliente | null> {
  const { data, error } = await crearClienteAdmin().from("payment_proofs")
    .select("id, restaurant_id, status, deleted_at, created_at, storage_path, expected_amount, wallet, duplicate")
    .eq("id", id).maybeSingle();
  if (error) throw new Error("No se pudo consultar la captura.");
  return (data as CapturaCliente | null) ?? null;
}

/** Bytes de la imagen guardada. Solo en memoria del servidor: no se copia ni se registra. */
export async function bytesCapturaCliente(ruta: string): Promise<Uint8Array> {
  const { data, error } = await crearClienteAdmin().storage.from(BUCKET_CAPTURAS).download(ruta);
  if (error || !data) throw new Error("No se pudo abrir la captura.");
  return new Uint8Array(await data.arrayBuffer());
}
