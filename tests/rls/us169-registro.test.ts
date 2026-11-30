import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// US-169 (Fase 2): crear_restaurante_propio en Supabase local. Crea cuentas temporales y borra
// todo al terminar (restaurantes y cuentas), aunque una prueba falle.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEMO_PASSWORD;
const cevicheria = "10000000-0000-0000-0000-000000000001";
const opciones = { auth: { persistSession: false, autoRefreshToken: false } };

let servicio: SupabaseClient;
const cuentas: string[] = [];
const restaurantes: string[] = [];
const sesiones: SupabaseClient[] = [];

async function cuentaNueva(): Promise<{ cliente: SupabaseClient; id: string }> {
  const correo = `us169-registro-${Date.now()}-${cuentas.length}@local.test`;
  const clave = `Temporal-${Date.now()}`;
  const { data, error } = await servicio.auth.admin.createUser({ email: correo, password: clave, email_confirm: true });
  if (error || !data.user) throw new Error("No se pudo crear la cuenta temporal");
  cuentas.push(data.user.id);
  const cliente = createClient(url!, anonKey!, opciones);
  const sesion = await cliente.auth.signInWithPassword({ email: correo, password: clave });
  if (sesion.error) throw new Error("No se pudo entrar con la cuenta temporal");
  sesiones.push(cliente);
  return { cliente, id: data.user.id };
}

const crear = (cliente: SupabaseClient, nombre = "Sanguchería La Esquina", local = "Local principal", persona = "Rosa Dueña") =>
  cliente.rpc("crear_restaurante_propio", { p_nombre: nombre, p_local: local, p_nombre_persona: persona });

beforeAll(() => {
  if (!url || !anonKey || !serviceKey || !password) throw new Error("Faltan variables de Supabase local");
  servicio = createClient(url, serviceKey, opciones);
});

afterAll(async () => {
  await Promise.all(sesiones.map((s) => s.auth.signOut({ scope: "local" })));
  for (const id of restaurantes) await servicio.from("restaurants").delete().eq("id", id); // en cascada: local, categorías, membresías
  for (const id of cuentas) await servicio.auth.admin.deleteUser(id);
});

describe("US-169 · crear_restaurante_propio", () => {
  it("crea restaurante, local, las 10 categorías estándar, el perfil y la membresía OWNER en una sola llamada", async () => {
    const { cliente, id } = await cuentaNueva();
    const { data: restauranteId, error } = await crear(cliente, "  Sanguchería   Ñaña  ");
    expect(error).toBeNull();
    restaurantes.push(restauranteId as string);

    const [rest, locales, categorias, perfil, membresias] = await Promise.all([
      servicio.from("restaurants").select("name, slug, active").eq("id", restauranteId).single(),
      servicio.from("branches").select("name").eq("restaurant_id", restauranteId),
      servicio.from("categories").select("name, sort_order").eq("restaurant_id", restauranteId).eq("active", true).order("sort_order"),
      servicio.from("users").select("full_name").eq("id", id).single(),
      servicio.from("staff_memberships").select("active, roles(code)").eq("user_id", id),
    ]);
    expect(rest.data).toEqual({ name: "Sanguchería Ñaña", slug: "sangucheria-nana", active: true });
    expect(locales.data).toEqual([{ name: "Local principal" }]);
    expect(categorias.data?.map((c) => c.name)).toEqual([
      "Entradas", "Sopas y caldos", "Ensaladas", "Platos de fondo", "Guarniciones",
      "Postres", "Menú infantil", "Bebidas sin alcohol", "Bebidas calientes", "Bebidas con alcohol",
    ]);
    expect(perfil.data).toEqual({ full_name: "Rosa Dueña" });
    expect(membresias.data).toEqual([{ active: true, roles: { code: "OWNER" } }]);

    // Con su propia sesión ya ve su restaurante (RLS de siempre).
    const propio = await cliente.from("restaurants").select("id").eq("id", restauranteId);
    expect(propio.data).toEqual([{ id: restauranteId }]);

    // No crea un segundo restaurante.
    const otraVez = await crear(cliente, "Otro restaurante");
    expect(otraVez.error?.message).toBe("ALREADY_HAS_RESTAURANT");
  });

  it("quien ya trabaja en un restaurante no puede crear otro", async () => {
    const dueno = createClient(url!, anonKey!, opciones);
    sesiones.push(dueno);
    await dueno.auth.signInWithPassword({ email: "dueno@demo.altoque.pe", password: password! });
    const r = await crear(dueno);
    expect(r.error?.message).toBe("ALREADY_HAS_RESTAURANT");
  });

  it("otra cuenta nueva no entra a un restaurante ajeno: crea el suyo, con otro slug, y no ve los demás", async () => {
    const { cliente } = await cuentaNueva();
    const { data: propio, error } = await crear(cliente, "Sanguchería Ñaña"); // mismo nombre que la primera prueba
    expect(error).toBeNull();
    restaurantes.push(propio as string);
    const { data } = await servicio.from("restaurants").select("slug").eq("id", propio).single();
    expect(data?.slug).toMatch(/^sangucheria-nana-[0-9a-f]{6}$/);
    for (const ajeno of [restaurantes[0], cevicheria]) {
      const lectura = await cliente.from("restaurants").select("id").eq("id", ajeno);
      expect(lectura.data).toEqual([]);
      const equipo = await cliente.from("staff_memberships").select("id").eq("restaurant_id", ajeno);
      expect(equipo.data).toEqual([]);
    }
  });

  it("valida los textos y exige sesión", async () => {
    const { cliente } = await cuentaNueva();
    expect((await crear(cliente, "A")).error?.message).toBe("INVALID_RESTAURANT_NAME");
    expect((await crear(cliente, "Válido", "L")).error?.message).toBe("INVALID_BRANCH_NAME");
    expect((await crear(cliente, "Válido", "Local", "x".repeat(81))).error?.message).toBe("INVALID_NAME");
    const anonimo = createClient(url!, anonKey!, opciones);
    expect((await crear(anonimo)).error).not.toBeNull();
    // Ningún intento fallido dejó restaurantes a medias.
    const { data } = await servicio.from("restaurants").select("id").eq("name", "Válido");
    expect(data).toEqual([]);
  });
});
