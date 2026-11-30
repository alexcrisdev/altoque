import "server-only";
import { connection } from "next/server";
import { rutaInicial } from "@/features/auth/permisos";
import { cuentaActual, membresiasDe } from "./registro";

// US-169 (Fase 2): lo que necesita la pantalla «Crear mi restaurante». Solo servidor (no es una acción).
// Sin sesión → /registro. Si la cuenta ya pertenece a un restaurante → su panel (o /sin-acceso).
export async function prepararRegistro(): Promise<{ irA: string } | { irA: null; nombre: string; correo: string }> {
  await connection();
  const cuenta = await cuentaActual();
  if (!cuenta) return { irA: "/registro" };
  const { roles, alguna } = await membresiasDe(cuenta.id);
  if (alguna) return { irA: rutaInicial(roles) };
  return { irA: null, nombre: cuenta.nombre, correo: cuenta.correo };
}
