import "server-only";
import { crearClienteServidor } from "../../../lib/supabase/server";
import { obtenerCuentaMesa, obtenerCuentaParaLlevar } from "../../pago-cierre/cuentas";
import type { CuentaACobrar } from "../../pago-cierre/pago-logica";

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

/** ¿Ese n.º de operación ya está en otro pago Yape del restaurante? (no cuenta los rechazados). */
export async function operacionYaUsada(restauranteId: string, numeroOperacion: string): Promise<boolean> {
  const supabase = await crearClienteServidor();
  const { count, error } = await supabase
    .from("payments")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restauranteId)
    .eq("method", "YAPE")
    .eq("reference", numeroOperacion)
    .neq("status", "FAILED");
  if (error) throw new Error("No se pudo revisar el n.º de operación.");
  return (count ?? 0) > 0;
}
