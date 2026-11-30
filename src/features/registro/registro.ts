import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { Rol } from "@/features/auth/permisos";
import type { DatosRestaurante } from "./logica";

// US-169 (Fase 2): única capa que habla con Supabase para «Crear mi restaurante». Con la sesión de
// la persona: la base valida auth.uid() y que aún no pertenezca a ningún restaurante.

export async function cuentaActual(): Promise<{ id: string; nombre: string; correo: string } | null> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const meta = data.user.user_metadata ?? {};
  const nombre = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : "";
  return { id: data.user.id, nombre, correo: data.user.email ?? "" };
}

/** Roles activos y si tiene alguna membresía (aunque esté desactivada). */
export async function membresiasDe(userId: string): Promise<{ roles: Rol[]; alguna: boolean }> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.from("staff_memberships").select("active, roles(code)").eq("user_id", userId);
  const filas = (data ?? []) as unknown as { active: boolean; roles: { code: Rol } | { code: Rol }[] | null }[];
  const roles = filas.filter((f) => f.active).flatMap((f) => (Array.isArray(f.roles) ? f.roles.map((r) => r.code) : f.roles ? [f.roles.code] : []));
  return { roles, alguna: filas.length > 0 };
}

export async function crearRestaurantePropio(datos: DatosRestaurante): Promise<{ ok: true } | { ok: false; codigo: string }> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("crear_restaurante_propio", {
    p_nombre: datos.nombre, p_local: datos.local, p_nombre_persona: datos.persona,
  });
  return error ? { ok: false, codigo: error.message } : { ok: true };
}
