import "server-only";
import { crearClienteServidor } from "../../lib/supabase/server";
import { normalizarTarjetas, type IdTarjeta } from "./tarjetas";

// US-155 (personalizable): única capa que habla con dashboard_preferences. Con la sesión: la RLS
// deja leer y escribir solo las filas propias en un restaurante donde es OWNER o ADMIN activo.

/** Tarjetas guardadas (en orden). Sin fila o si falla la lectura: «Completo». */
export async function leerTarjetas(restauranteId: string, userId: string): Promise<IdTarjeta[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.from("dashboard_preferences").select("cards")
    .eq("user_id", userId).eq("restaurant_id", restauranteId).maybeSingle<{ cards: string[] }>();
  return normalizarTarjetas(error ? null : data?.cards);
}

export async function guardarTarjetas(restauranteId: string, userId: string, tarjetas: readonly IdTarjeta[]): Promise<boolean> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("dashboard_preferences")
    .upsert({ user_id: userId, restaurant_id: restauranteId, cards: tarjetas }, { onConflict: "user_id,restaurant_id" });
  return !error;
}

/** Sin fila = «Completo». */
export async function borrarTarjetas(restauranteId: string, userId: string): Promise<boolean> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.from("dashboard_preferences").delete().eq("user_id", userId).eq("restaurant_id", restauranteId);
  return !error;
}
