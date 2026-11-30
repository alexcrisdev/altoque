"use server";

import { redirect } from "next/navigation";
import { rutaInicial } from "@/features/auth/permisos";
import { crearRestaurantePropio, cuentaActual, membresiasDe } from "./registro";
import { mensajeErrorRegistro, validarRestaurante, type ErroresRestaurante } from "./logica";

// US-169 (Fase 2): «Crear mi restaurante». Solo con sesión; la base crea todo en una transacción y
// rechaza si la cuenta ya pertenece a un restaurante. Al terminar entra a /admin, donde Toqui ofrece
// la bienvenida y «Primeros pasos» (US-154).
export type EstadoRegistro = {
  error: string | null;
  errores?: ErroresRestaurante;
  valores?: { nombre: string; local: string; persona: string };
};

export async function crearRestauranteAction(_anterior: EstadoRegistro, formData: FormData): Promise<EstadoRegistro> {
  const cuenta = await cuentaActual();
  if (!cuenta) redirect("/registro");
  const valores = {
    nombre: String(formData.get("nombre") ?? "").slice(0, 200),
    local: String(formData.get("local") ?? "").slice(0, 200),
    persona: String(formData.get("persona") ?? "").slice(0, 200),
  };
  const validacion = validarRestaurante(valores);
  if (!validacion.ok) return { error: "Revisa los datos marcados.", errores: validacion.errores, valores };

  const r = await crearRestaurantePropio(validacion.valor);
  if (!r.ok) {
    if (r.codigo.includes("ALREADY_HAS_RESTAURANT")) redirect(rutaInicial((await membresiasDe(cuenta.id)).roles));
    return { error: mensajeErrorRegistro(r.codigo), valores };
  }
  redirect("/admin");
}
