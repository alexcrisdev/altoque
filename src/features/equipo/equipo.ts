import "server-only";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { Rol } from "@/features/auth/permisos";
import type { TipoEnlace } from "@/features/auth/enlaces-logica";
import {
  armarEquipo, esRol, MAX_HISTORIAL,
  type AccionCambio, type Cambio, type DatosAuthFila, type MembresiaFila, type Miembro,
} from "./logica";

// US-169: única capa que habla con Supabase para la sección «Equipo».
// - Membresías e historial: con la sesión del usuario (RLS: solo dueño/admin de su restaurante).
// - Nombre, correo y último acceso: con el cliente admin (Auth), SOLO de personas con
//   membresía en este restaurante (la función equipo_datos_auth filtra por restaurante).
// - Cambios: funciones de la base con la sesión del usuario (validan su rol otra vez).

type Resultado = { ok: true } | { ok: false; codigo: string };

function resultado(error: { message?: string } | null): Resultado {
  return error ? { ok: false, codigo: error.message ?? "ERROR" } : { ok: true };
}

export async function listarEquipo(restauranteId: string): Promise<Miembro[]> {
  const supabase = await crearClienteServidor();
  const [membresias, datos] = await Promise.all([
    supabase.from("staff_memberships").select("user_id, active, roles(code)").eq("restaurant_id", restauranteId),
    crearClienteAdmin().rpc("equipo_datos_auth", { p_restaurante: restauranteId }),
  ]);
  if (membresias.error || datos.error) throw new Error("No se pudo leer el equipo");
  const filas: MembresiaFila[] = (membresias.data ?? []).flatMap((m) => {
    const relacion = m.roles as unknown as { code: string } | { code: string }[] | null;
    const rol = Array.isArray(relacion) ? relacion[0]?.code : relacion?.code;
    return esRol(rol) ? [{ userId: m.user_id as string, rol, activo: Boolean(m.active) }] : [];
  });
  const auth: DatosAuthFila[] = ((datos.data ?? []) as {
    user_id: string; full_name: string | null; email: string | null; last_sign_in_at: string | null; pendiente: boolean;
  }[]).map((d) => ({ userId: d.user_id, nombre: d.full_name, correo: d.email, ultimoAcceso: d.last_sign_in_at, pendiente: d.pendiente }));
  return armarEquipo(filas, auth);
}

export async function listarHistorial(restauranteId: string): Promise<Cambio[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("staff_changes")
    .select("id, action, actor_user_id, target_user_id, old_role, new_role, reason, created_at")
    .eq("restaurant_id", restauranteId)
    .order("created_at", { ascending: false })
    .limit(MAX_HISTORIAL);
  if (error) throw new Error("No se pudo leer el historial");
  return (data ?? []).map((c) => ({
    id: c.id,
    accion: c.action as AccionCambio,
    actorId: c.actor_user_id,
    objetivoId: c.target_user_id,
    rolAnterior: esRol(c.old_role) ? c.old_role : null,
    rolNuevo: esRol(c.new_role) ? c.new_role : null,
    motivo: c.reason,
    fecha: c.created_at,
  }));
}

// ¿El correo ya tiene cuenta en AlToque? (solo servidor, con la clave de servicio)
export async function buscarCuentaPorCorreo(correo: string): Promise<string | null> {
  const { data, error } = await crearClienteAdmin().rpc("equipo_usuario_por_correo", { p_correo: correo });
  if (error) throw new Error("No se pudo revisar el correo");
  return (data as string | null) ?? null;
}

// Genera un enlace de un solo uso (invitación o restablecer acceso). Devuelve solo el id y el
// hash del token: nunca el código de 6 dígitos ni el enlace de Supabase, y nada se guarda.
// Si el correo no tiene cuenta, la invitación la crea. Un enlace nuevo anula el anterior.
export async function generarEnlaceAuth(
  tipo: TipoEnlace,
  correo: string,
  nombre?: string,
): Promise<{ ok: true; userId: string; tokenHash: string } | { ok: false; codigo: string }> {
  const admin = crearClienteAdmin();
  const { data, error } = tipo === "invite"
    ? await admin.auth.admin.generateLink({ type: "invite", email: correo, options: nombre ? { data: { full_name: nombre } } : undefined })
    : await admin.auth.admin.generateLink({ type: "recovery", email: correo });
  if (error || !data.user || !data.properties?.hashed_token) {
    return { ok: false, codigo: (error as { code?: string } | null)?.code ?? "LINK_FAILED" };
  }
  return { ok: true, userId: data.user.id, tokenHash: data.properties.hashed_token };
}

// Deshace una cuenta recién creada si no se pudo agregar al equipo (evita cuentas huérfanas).
export async function borrarCuentaRecienCreada(userId: string): Promise<void> {
  await crearClienteAdmin().auth.admin.deleteUser(userId);
}

export async function agregarMiembro(
  restauranteId: string, userId: string, nombre: string, rol: Rol, invitado: boolean,
): Promise<Resultado> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("equipo_agregar_miembro", {
    p_restaurante: restauranteId, p_usuario: userId, p_nombre: nombre, p_rol: rol, p_invitado: invitado,
  });
  return resultado(error);
}

export async function cambiarRol(restauranteId: string, userId: string, rolActual: Rol, rolNuevo: Rol): Promise<Resultado> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("equipo_cambiar_rol", {
    p_restaurante: restauranteId, p_usuario: userId, p_rol_actual: rolActual, p_rol_nuevo: rolNuevo,
  });
  return resultado(error);
}

export async function cambiarEstado(restauranteId: string, userId: string, activo: boolean, motivo: string | null): Promise<Resultado> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("equipo_cambiar_estado", {
    p_restaurante: restauranteId, p_usuario: userId, p_activo: activo, p_motivo: motivo,
  });
  return resultado(error);
}

export async function registrarEnlace(restauranteId: string, userId: string, accion: "INVITE" | "RESET_ACCESS"): Promise<Resultado> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("equipo_registrar_enlace", {
    p_restaurante: restauranteId, p_usuario: userId, p_accion: accion,
  });
  return resultado(error);
}
