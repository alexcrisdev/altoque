// US-166: qué se verifica (lógica pura, sin navegador ni servidor).
import type { CuentaACobrar } from "../../pago-cierre/pago-logica";

/** Caja: cobro de una cuenta. Cuentas del admin: un Yape «Por verificar» ya registrado. */
export type ObjetivoVerificacion =
  | { modo: "COBRO"; cuenta: CuentaACobrar }
  | { modo: "PAGO"; pagoId: string };

/** Lo que se manda a la acción: solo ids y la captura recortada (el monto lo saca la base). */
export function datosVerificacion(objetivo: ObjetivoVerificacion, captura: Blob): FormData {
  const datos = new FormData();
  datos.set("modo", objetivo.modo);
  if (objetivo.modo === "COBRO") {
    datos.set("tipo", objetivo.cuenta.tipo);
    datos.set("id", objetivo.cuenta.id);
  } else datos.set("pagoId", objetivo.pagoId);
  datos.set("captura", captura, "captura");
  return datos;
}
