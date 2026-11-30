"use server";

import { refresh } from "next/cache";
import { requerirPanel } from "../auth/sesion";
import { borrarTarjetas, guardarTarjetas } from "./preferencias";
import { COMPLETO, tarjeta, validarTarjetas } from "./tarjetas";

// US-155 (personalizable): guarda qué tarjetas ve esta persona en su Dashboard. La usan el panel
// «⚙ Personalizar» y el botón «Aplicar» de Toqui. Siempre el usuario y el restaurante de la sesión.
export type ResultadoTarjetas = { ok: true; mensaje: string } | { ok: false; mensaje: string };

export async function guardarTarjetasAction(entrada: unknown): Promise<ResultadoTarjetas> {
  const { restauranteId, usuario } = await requerirPanel("admin");
  const validacion = validarTarjetas(entrada);
  if (!validacion.ok) return { ok: false, mensaje: validacion.error };
  const { tarjetas } = validacion;
  const completo = tarjetas.length === COMPLETO.length && tarjetas.every((id, i) => id === COMPLETO[i]);
  const ok = completo ? await borrarTarjetas(restauranteId, usuario.id) : await guardarTarjetas(restauranteId, usuario.id, tarjetas);
  if (!ok) return { ok: false, mensaje: "No se pudo guardar. Inténtalo otra vez." };
  refresh();
  return {
    ok: true,
    mensaje: completo ? "Guardado: Dashboard completo." : `Guardado: ${tarjetas.map((id) => tarjeta(id).nombre).join(", ")}.`,
  };
}
