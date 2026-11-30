import { afterAll, beforeAll, expect, it, describe } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
let local = false;
try { local = !!url && ["127.0.0.1", "localhost"].includes(new URL(url).hostname); } catch {}
const restaurante = "10000000-0000-0000-0000-000000000001";
const pedidos: string[] = [];
let servidor: SupabaseClient, caja: SupabaseClient, qr: string, bebida: string, plato: string;

function exigir<T>(resultado: { data: T | null; error: { message: string } | null }): NonNullable<T> {
  if (resultado.error || resultado.data == null) throw new Error(resultado.error?.message ?? "Sin datos");
  return resultado.data;
}

describe.skipIf(!local)("US-165 · preparación tras el pago, solo Supabase local", () => {
  beforeAll(async () => {
    servidor = createClient(url!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    caja = createClient(url!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const sesion = await caja.auth.signInWithPassword({ email: "caja@demo.altoque.pe", password: process.env.DEMO_PASSWORD! });
    if (sesion.error || !sesion.data.user) throw new Error("No se pudo iniciar la sesión de caja local.");
    qr = exigir(await servidor.from("qr_codes").select("id").eq("restaurant_id", restaurante)
      .eq("purpose", "TAKEAWAY").eq("active", true).limit(1).single<{ id: string }>()).id;
    const categoria = exigir(await servidor.from("categories").select("id").eq("restaurant_id", restaurante).limit(1)
      .single<{ id: string }>()).id;
    const productos = exigir(await servidor.from("products").insert([false, true].map((preparacion) => ({
      restaurant_id: restaurante, category_id: categoria, price: 10, available: true, active: true,
      name: "Prueba US-165 " + crypto.randomUUID(), requires_preparation: preparacion,
    }))).select("id, requires_preparation").overrideTypes<{ id: string; requires_preparation: boolean }[], { merge: false }>());
    bebida = productos.find((p) => !p.requires_preparation)!.id;
    plato = productos.find((p) => p.requires_preparation)!.id;
  });

  afterAll(async () => {
    if (!servidor) return;
    for (const id of pedidos) {
      await servidor.from("payments").delete().eq("order_id", id);
      await servidor.from("orders").delete().eq("id", id);
    }
    const productos = [bebida, plato].filter(Boolean);
    if (productos.length) await servidor.from("products").delete().in("id", productos);
  });

  it.each([false, true])("solo sustituye preparación cuando todas las líneas son envasadas (mixto: %s)", async (mixto) => {
    const insumos = mixto ? [bebida, plato] : [bebida];
    const id = exigir(await servidor.rpc("registrar_pedido_cliente", {
      p_qr_code_id: qr, p_idempotency_key: crypto.randomUUID(),
      p_items: insumos.map((productoId) => ({ productoId, cantidad: 1, observacion: "Prueba US-165" })),
      p_modality: "TAKEAWAY", p_customer_name: "Prueba US-165", p_customer_phone: "999999999",
      p_alergia_respuesta: "NONE", p_alergenos: [], p_alergia_detalle: null,
    }).single<{ pedido_id: string }>()).pedido_id;
    pedidos.push(id);
    const estado = async () => exigir(await servidor.from("orders").select("status,ready_at").eq("id", id)
      .single<{ status: string; ready_at: string | null }>());
    expect((await estado()).status).toBe("PENDING");
    const monto = insumos.length * 10;
    exigir(await caja.rpc("registrar_pago", {
      p_sesion_id: null, p_pedido_id: id, p_metodo: "CASH", p_monto: monto,
      p_recibido: monto, p_referencia: null, p_aprobado: null, p_clave: crypto.randomUUID(),
    }).single());
    expect((await estado()).status).toBe(mixto ? "IN_PROGRESS" : "READY");
    const lineas = exigir(await servidor.from("order_items").select("product_id,requires_preparation").eq("order_id", id)
      .eq("requires_preparation", true));
    expect(lineas.map((linea) => linea.product_id)).toEqual(mixto ? [plato] : []);
  });
});
