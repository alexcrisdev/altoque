import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// US-155 (Dashboard personalizable): RLS de dashboard_preferences en Supabase local. Borra sus filas
// al terminar, aunque una prueba falle.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEMO_PASSWORD;
const cevicheria = "10000000-0000-0000-0000-000000000001";
const opciones = { auth: { persistSession: false, autoRefreshToken: false } };

let servicio: SupabaseClient;
const sesiones: SupabaseClient[] = [];
const ids: Record<string, string> = {};
const c: Record<string, SupabaseClient> = {};

async function entrar(nombre: string, email: string) {
  const cliente = createClient(url!, anonKey!, opciones);
  const { data, error } = await cliente.auth.signInWithPassword({ email, password: password! });
  if (error || !data.user) throw new Error(`No se pudo entrar como ${nombre}`);
  sesiones.push(cliente);
  c[nombre] = cliente;
  ids[nombre] = data.user.id;
}

const tabla = (cliente: SupabaseClient) => cliente.from("dashboard_preferences");

beforeAll(async () => {
  if (!url || !anonKey || !serviceKey || !password) throw new Error("Faltan variables de Supabase local");
  servicio = createClient(url, serviceKey, opciones);
  await Promise.all([
    entrar("dueno", "dueno@demo.altoque.pe"), entrar("admin", "admin@demo.altoque.pe"),
    entrar("mesero", "mesero@demo.altoque.pe"), entrar("duenoPolleria", "dueno@polleria.demo"),
  ]);
  await servicio.from("dashboard_preferences").delete().in("user_id", Object.values(ids));
}, 30_000);

afterAll(async () => {
  await servicio.from("dashboard_preferences").delete().in("user_id", Object.values(ids));
  await Promise.all(sesiones.map((s) => s.auth.signOut({ scope: "local" })));
});

describe("US-155 · preferencias del Dashboard (RLS)", () => {
  it("el cliente de servicio inserta una fila válida sin error (el check se puede evaluar)", async () => {
    const { error } = await tabla(servicio).upsert({ user_id: ids.admin, restaurant_id: cevicheria, cards: ["ventas", "grafico", "top"] });
    expect(error).toBeNull();
    const { data } = await tabla(servicio).select("cards").eq("user_id", ids.admin).eq("restaurant_id", cevicheria).single();
    expect(data?.cards).toEqual(["ventas", "grafico", "top"]);
  });

  it("cada uno guarda y lee SUS preferencias; la base rechaza listas mal formadas", async () => {
    const guardar = await tabla(c.dueno).upsert({ user_id: ids.dueno, restaurant_id: cevicheria, cards: ["tiempo-cocina", "alertas"] });
    expect(guardar.error).toBeNull();
    const propias = await tabla(c.dueno).select("cards, updated_at").eq("user_id", ids.dueno);
    expect(propias.data?.[0]?.cards).toEqual(["tiempo-cocina", "alertas"]);
    expect(propias.data?.[0]?.updated_at).toBeTruthy();
    for (const malas of [["ventas", "ventas"], [], ["Ventas!"]]) {
      const r = await tabla(c.dueno).upsert({ user_id: ids.dueno, restaurant_id: cevicheria, cards: malas });
      expect(r.error, JSON.stringify(malas)).not.toBeNull();
    }
  });

  it("un usuario no lee ni cambia la fila de otro", async () => {
    const leer = await tabla(c.dueno).select("cards").eq("user_id", ids.admin);
    expect(leer.data).toEqual([]);
    const cambiar = await tabla(c.dueno).update({ cards: ["ventas"] }).eq("user_id", ids.admin).select("user_id");
    expect(cambiar.data ?? []).toEqual([]);
    const borrar = await tabla(c.dueno).delete().eq("user_id", ids.admin).select("user_id");
    expect(borrar.data ?? []).toEqual([]);
    const suplantar = await tabla(c.dueno).insert({ user_id: ids.duenoPolleria, restaurant_id: cevicheria, cards: ["ventas"] });
    expect(suplantar.error).not.toBeNull();
    // La fila del admin sigue igual.
    const { data } = await tabla(servicio).select("cards").eq("user_id", ids.admin).single();
    expect(data?.cards).toEqual(["ventas", "grafico", "top"]);
  });

  it("no se puede guardar en un restaurante donde es mesero, ni en uno ajeno", async () => {
    const mesero = await tabla(c.mesero).insert({ user_id: ids.mesero, restaurant_id: cevicheria, cards: ["ventas"] });
    expect(mesero.error).not.toBeNull();
    const ajeno = await tabla(c.duenoPolleria).insert({ user_id: ids.duenoPolleria, restaurant_id: cevicheria, cards: ["ventas"] });
    expect(ajeno.error).not.toBeNull();
    const { data } = await tabla(servicio).select("user_id").in("user_id", [ids.mesero, ids.duenoPolleria]);
    expect(data).toEqual([]);
  });
});
