import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// US-169 (Fase 1): reglas del equipo en la base (Supabase local). Crea una persona temporal en
// la Cevichería y la borra al terminar (con su historial), aunque una prueba falle.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEMO_PASSWORD;
const cevicheria = "10000000-0000-0000-0000-000000000001";
const opciones = { auth: { persistSession: false, autoRefreshToken: false } };

let servicio: SupabaseClient;
const sesiones: SupabaseClient[] = [];
const ids: Record<string, string> = {};
let temporal = "";

async function entrar(email: string, clave = password!) {
  const cliente = createClient(url!, anonKey!, opciones);
  const { data, error } = await cliente.auth.signInWithPassword({ email, password: clave });
  if (error || !data.user) throw new Error(`No se pudo iniciar sesión como ${email}`);
  sesiones.push(cliente);
  return { cliente, id: data.user.id };
}

let dueno: SupabaseClient;
let admin: SupabaseClient;
let duenoPolleria: SupabaseClient;

beforeAll(async () => {
  if (!url || !anonKey || !serviceKey || !password) throw new Error("Faltan variables de Supabase local");
  servicio = createClient(url, serviceKey, opciones);
  ({ cliente: dueno, id: ids.dueno } = await entrar("dueno@demo.altoque.pe"));
  ({ cliente: admin, id: ids.admin } = await entrar("admin@demo.altoque.pe"));
  ({ cliente: duenoPolleria, id: ids.duenoPolleria } = await entrar("dueno@polleria.demo"));

  const correo = `us169-${Date.now()}@local.test`;
  const { data, error } = await servicio.auth.admin.createUser({ email: correo, password: `Temporal-${Date.now()}`, email_confirm: true });
  if (error || !data.user) throw new Error("No se pudo crear la persona temporal");
  temporal = data.user.id;
  const agregado = await dueno.rpc("equipo_agregar_miembro", {
    p_restaurante: cevicheria, p_usuario: temporal, p_nombre: "Temporal US-169", p_rol: "WAITER", p_invitado: true,
  });
  if (agregado.error) throw new Error(`No se pudo agregar la persona temporal: ${agregado.error.message}`);
}, 30_000);

afterAll(async () => {
  if (temporal) {
    await servicio.from("staff_changes").delete().eq("target_user_id", temporal);
    await servicio.auth.admin.deleteUser(temporal);
  }
  await Promise.all(sesiones.map((s) => s.auth.signOut({ scope: "local" })));
});

describe("US-169 · equipo en la base", () => {
  it("el admin no puede tocar al dueño (ni por función ni directo en la tabla)", async () => {
    const estado = await admin.rpc("equipo_cambiar_estado", { p_restaurante: cevicheria, p_usuario: ids.dueno, p_activo: false, p_motivo: null });
    expect(estado.error?.message).toBe("FORBIDDEN");
    const rol = await admin.rpc("equipo_cambiar_rol", { p_restaurante: cevicheria, p_usuario: ids.dueno, p_rol_actual: "OWNER", p_rol_nuevo: "WAITER" });
    expect(rol.error?.message).toBe("FORBIDDEN");
    const enlace = await admin.rpc("equipo_registrar_enlace", { p_restaurante: cevicheria, p_usuario: ids.dueno, p_accion: "RESET_ACCESS" });
    expect(enlace.error?.message).toBe("FORBIDDEN");
    // La política existente ya lo impedía: el update directo no toca ninguna fila del dueño.
    const { data: ownerRole } = await servicio.from("roles").select("id").eq("code", "OWNER").single();
    const directo = await admin.from("staff_memberships").update({ active: false })
      .eq("user_id", ids.dueno).eq("restaurant_id", cevicheria).eq("role_id", ownerRole!.id).select("id");
    expect(directo.data ?? []).toEqual([]);
    const sigue = await servicio.from("staff_memberships").select("active").eq("user_id", ids.dueno).eq("restaurant_id", cevicheria);
    expect(sigue.data?.every((m) => m.active)).toBe(true);
  });

  it("nadie se desactiva ni se cambia el rol a sí mismo", async () => {
    const estado = await dueno.rpc("equipo_cambiar_estado", { p_restaurante: cevicheria, p_usuario: ids.dueno, p_activo: false, p_motivo: null });
    expect(estado.error?.message).toBe("SELF_FORBIDDEN");
    const rol = await admin.rpc("equipo_cambiar_rol", { p_restaurante: cevicheria, p_usuario: ids.admin, p_rol_actual: "ADMIN", p_rol_nuevo: "WAITER" });
    expect(rol.error?.message).toBe("SELF_FORBIDDEN");
  });

  it("el restaurante nunca queda sin un dueño activo (también con la clave de servicio)", async () => {
    const { data: ownerRole } = await servicio.from("roles").select("id").eq("code", "OWNER").single();
    const desactivar = await servicio.from("staff_memberships").update({ active: false })
      .eq("user_id", ids.dueno).eq("restaurant_id", cevicheria).eq("role_id", ownerRole!.id);
    expect(desactivar.error?.message).toBe("LAST_OWNER");
    const borrar = await servicio.from("staff_memberships").delete()
      .eq("user_id", ids.dueno).eq("restaurant_id", cevicheria).eq("role_id", ownerRole!.id);
    expect(borrar.error?.message).toBe("LAST_OWNER");
    const { data: cocinaRole } = await servicio.from("roles").select("id").eq("code", "KITCHEN").single();
    const cambiar = await servicio.from("staff_memberships").update({ role_id: cocinaRole!.id })
      .eq("user_id", ids.dueno).eq("restaurant_id", cevicheria).eq("role_id", ownerRole!.id);
    expect(cambiar.error?.message).toBe("LAST_OWNER");
  });

  it("otro restaurante no ve el equipo ni el historial, ni puede modificarlo", async () => {
    const equipo = await duenoPolleria.from("staff_memberships").select("id").eq("restaurant_id", cevicheria);
    expect(equipo.data ?? []).toEqual([]);
    const historial = await duenoPolleria.from("staff_changes").select("id").eq("restaurant_id", cevicheria);
    expect(historial.error).toBeNull();
    expect(historial.data).toEqual([]);
    const cambio = await duenoPolleria.rpc("equipo_cambiar_estado", { p_restaurante: cevicheria, p_usuario: temporal, p_activo: false, p_motivo: null });
    expect(cambio.error?.message).toBe("FORBIDDEN");
    // Ni metiendo a la persona en su propio restaurante para tocarla desde ahí.
    const ajeno = await duenoPolleria.rpc("equipo_cambiar_estado", {
      p_restaurante: "10000000-0000-0000-0000-000000000002", p_usuario: temporal, p_activo: false, p_motivo: null,
    });
    expect(ajeno.error?.message).toBe("NOT_MEMBER");
  });

  it("el navegador no escribe el historial ni lee datos de Auth", async () => {
    const insertar = await dueno.from("staff_changes").insert({ restaurant_id: cevicheria, action: "INVITE" });
    expect(insertar.error).not.toBeNull();
    const correo = await dueno.rpc("equipo_usuario_por_correo", { p_correo: "admin@demo.altoque.pe" });
    expect(correo.error).not.toBeNull();
    const datos = await dueno.rpc("equipo_datos_auth", { p_restaurante: cevicheria });
    expect(datos.error).not.toBeNull();
    // El servidor (service_role) sí, y solo con personas de ese restaurante.
    const servidor = await servicio.rpc("equipo_datos_auth", { p_restaurante: cevicheria });
    expect(servidor.error).toBeNull();
    const personas = (servidor.data as { user_id: string }[]).map((p) => p.user_id);
    expect(personas).toContain(temporal);
    expect(personas).not.toContain(ids.duenoPolleria);
  });

  it("cada cambio queda en el historial (y el admin lo ve)", async () => {
    const pasos = [
      await admin.rpc("equipo_cambiar_rol", { p_restaurante: cevicheria, p_usuario: temporal, p_rol_actual: "WAITER", p_rol_nuevo: "CASHIER" }),
      await admin.rpc("equipo_cambiar_estado", { p_restaurante: cevicheria, p_usuario: temporal, p_activo: false, p_motivo: "Prueba US-169" }),
      await dueno.rpc("equipo_cambiar_estado", { p_restaurante: cevicheria, p_usuario: temporal, p_activo: true, p_motivo: null }),
      await dueno.rpc("equipo_registrar_enlace", { p_restaurante: cevicheria, p_usuario: temporal, p_accion: "RESET_ACCESS" }),
    ];
    expect(pasos.map((p) => p.error?.message ?? "ok")).toEqual(["ok", "ok", "ok", "ok"]);

    const repetido = await dueno.rpc("equipo_cambiar_estado", { p_restaurante: cevicheria, p_usuario: temporal, p_activo: true, p_motivo: null });
    expect(repetido.error?.message).toBe("NO_CHANGE");
    const duplicado = await dueno.rpc("equipo_agregar_miembro", {
      p_restaurante: cevicheria, p_usuario: temporal, p_nombre: "Otra vez", p_rol: "KITCHEN", p_invitado: false,
    });
    expect(duplicado.error?.message).toBe("ALREADY_MEMBER");
    const invitarDueno = await dueno.rpc("equipo_agregar_miembro", {
      p_restaurante: cevicheria, p_usuario: ids.duenoPolleria, p_nombre: "Dueño", p_rol: "OWNER", p_invitado: false,
    });
    expect(invitarDueno.error?.message).toBe("INVALID_ROLE");

    const { data, error } = await admin.from("staff_changes")
      .select("action, actor_user_id, old_role, new_role, reason")
      .eq("target_user_id", temporal).order("created_at");
    expect(error).toBeNull();
    expect(data).toEqual([
      { action: "INVITE", actor_user_id: ids.dueno, old_role: null, new_role: "WAITER", reason: null },
      { action: "ROLE_CHANGE", actor_user_id: ids.admin, old_role: "WAITER", new_role: "CASHIER", reason: null },
      { action: "DEACTIVATE", actor_user_id: ids.admin, old_role: null, new_role: null, reason: "Prueba US-169" },
      { action: "REACTIVATE", actor_user_id: ids.dueno, old_role: null, new_role: null, reason: null },
      { action: "RESET_ACCESS", actor_user_id: ids.dueno, old_role: null, new_role: null, reason: null },
    ]);
  });

  it("al desactivar, la persona deja de tener roles activos (pierde el acceso)", async () => {
    const { data: u } = await servicio.auth.admin.getUserById(temporal);
    expect(u.user?.id).toBe(temporal);
    await dueno.rpc("equipo_cambiar_estado", { p_restaurante: cevicheria, p_usuario: temporal, p_activo: false, p_motivo: null });
    const activas = await servicio.from("staff_memberships").select("id").eq("user_id", temporal).eq("active", true);
    expect(activas.data).toEqual([]);
  });
});
