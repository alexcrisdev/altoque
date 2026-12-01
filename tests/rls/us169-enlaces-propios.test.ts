import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// US-169 (revisión Sprint 12): nadie se queda con una cuenta ajena (Supabase local).
// - equipo_registrar_enlace: solo personal que trabaja ÚNICAMENTE en este restaurante y no es OWNER.
// - equipo_agregar_miembro: no agrega cuentas que ya existían.
// Crea personas temporales en la Cevichería y las borra al terminar (con su historial).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEMO_PASSWORD;
const cevicheria = "10000000-0000-0000-0000-000000000001";
const polleria = "10000000-0000-0000-0000-000000000002";
const opciones = { auth: { persistSession: false, autoRefreshToken: false } };

let servicio: SupabaseClient;
let dueno: SupabaseClient;
let cerrar: () => Promise<unknown>;
const temporales: string[] = [];
const roles: Record<string, number> = {};

async function personaTemporal(nombre: string) {
  const { data, error } = await servicio.auth.admin.createUser({
    email: `us169-propio-${Date.now()}-${temporales.length}@local.test`, password: `Temporal-${Date.now()}-x`, email_confirm: true,
  });
  if (error || !data.user) throw new Error("No se pudo crear la persona temporal");
  temporales.push(data.user.id);
  const agregado = await dueno.rpc("equipo_agregar_miembro", {
    p_restaurante: cevicheria, p_usuario: data.user.id, p_nombre: nombre, p_rol: "WAITER", p_invitado: true,
  });
  if (agregado.error) throw new Error(`No se pudo agregar la persona temporal: ${agregado.error.message}`);
  return data.user.id;
}

async function membresiaExtra(usuario: string, restaurante: string, rol: string) {
  const { error } = await servicio.from("staff_memberships").insert({ user_id: usuario, restaurant_id: restaurante, role_id: roles[rol], active: true });
  if (error) throw new Error(`No se pudo preparar la membresía extra: ${error.message}`);
}

const resetear = (usuario: string) =>
  dueno.rpc("equipo_registrar_enlace", { p_restaurante: cevicheria, p_usuario: usuario, p_accion: "RESET_ACCESS" });

beforeAll(async () => {
  if (!url || !anonKey || !serviceKey || !password) throw new Error("Faltan variables de Supabase local");
  servicio = createClient(url, serviceKey, opciones);
  dueno = createClient(url, anonKey, opciones);
  const { error } = await dueno.auth.signInWithPassword({ email: "dueno@demo.altoque.pe", password });
  if (error) throw new Error("No se pudo iniciar sesión como dueño");
  cerrar = () => dueno.auth.signOut({ scope: "local" });
  const { data } = await servicio.from("roles").select("id, code");
  for (const r of data ?? []) roles[r.code] = r.id;
}, 30_000);

afterAll(async () => {
  for (const id of temporales) {
    await servicio.from("staff_changes").delete().eq("target_user_id", id);
    await servicio.from("staff_memberships").delete().eq("user_id", id);
    await servicio.auth.admin.deleteUser(id);
  }
  await cerrar?.();
});

describe("US-169 · enlaces solo para personal propio", () => {
  it("acepta a un mesero que solo trabaja aquí", async () => {
    const propio = await personaTemporal("Mesero propio");
    expect((await resetear(propio)).error).toBeNull();
  });

  it("rechaza a quien también es parte de otro restaurante", async () => {
    const compartido = await personaTemporal("Mesero compartido");
    await membresiaExtra(compartido, polleria, "WAITER");
    expect((await resetear(compartido)).error?.message).toBe("FORBIDDEN");
    const invitar = await dueno.rpc("equipo_registrar_enlace", { p_restaurante: cevicheria, p_usuario: compartido, p_accion: "INVITE" });
    expect(invitar.error?.message).toBe("FORBIDDEN");
  });

  it("rechaza a un OWNER (aunque sea de este mismo restaurante)", async () => {
    const socio = await personaTemporal("Socio dueño");
    await membresiaExtra(socio, cevicheria, "OWNER");
    expect((await resetear(socio)).error?.message).toBe("FORBIDDEN");
  });

  it("no deja historial cuando rechaza", async () => {
    const { data } = await servicio.from("staff_changes").select("action, target_user_id")
      .in("target_user_id", temporales).eq("action", "RESET_ACCESS");
    expect(data?.map((c) => c.target_user_id)).toEqual([temporales[0]]);
  });
});

describe("US-169 · no se agregan cuentas que ya existían", () => {
  it("rechaza una cuenta que ya inició sesión o trabaja en otro restaurante", async () => {
    // El dueño de la Pollería: ya inició sesión y es OWNER de otro restaurante.
    const duenoPolleria = (await servicio.from("staff_memberships").select("user_id").eq("restaurant_id", polleria)
      .eq("role_id", roles.OWNER).limit(1).single()).data!.user_id as string;
    const ajeno = await dueno.rpc("equipo_agregar_miembro", {
      p_restaurante: cevicheria, p_usuario: duenoPolleria, p_nombre: "Dueño ajeno", p_rol: "WAITER", p_invitado: true,
    });
    expect(ajeno.error?.message).toBe("ACCOUNT_EXISTS");
    const sinInvitar = await dueno.rpc("equipo_agregar_miembro", {
      p_restaurante: cevicheria, p_usuario: duenoPolleria, p_nombre: "Dueño ajeno", p_rol: "WAITER", p_invitado: false,
    });
    expect(sinInvitar.error?.message).toBe("ACCOUNT_EXISTS");
    const sigueFuera = await servicio.from("staff_memberships").select("id").eq("user_id", duenoPolleria).eq("restaurant_id", cevicheria);
    expect(sigueFuera.data).toEqual([]);
  });
});
