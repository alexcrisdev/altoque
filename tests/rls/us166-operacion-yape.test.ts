import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// US-166: n.º de operación en la captura del cliente y ningún n.º repetido entre pagos Yape del
// mismo restaurante (trigger payments_us166_operacion_unica). Solo Supabase local: nunca escribe
// en la base compartida, aunque el runner cargue sus variables.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const local = (() => { try { return !!url && ["localhost", "127.0.0.1"].includes(new URL(url).hostname); } catch { return false; } })();
const CEVICHERIA = "10000000-0000-0000-0000-000000000001";
const POLLERIA = "10000000-0000-0000-0000-000000000002";

// Sin StockPrueba: un producto sin fila de stock del día se vende sin límite (y StockPrueba inicia
// sesión como ADMIN de la Cevichería, lo que fallaría en la Pollería).
type Restaurante = { id: string; sucursal: string; producto: string; original: { wallet_holder_name: string | null } };
let admin: SupabaseClient, caja: SupabaseClient, dueno2: SupabaseClient, mesero: SupabaseClient, anon: SupabaseClient;
let dueno: SupabaseClient, adminDemo: SupabaseClient, adminPolleria: SupabaseClient;
// ADMIN temporal de la Pollería (el seed no trae uno): se crea y se borra en esta prueba.
let adminPolleriaId: string | undefined;
let usuarioCaja: string;
const restaurantes = new Map<string, Restaurante>();
const cuentas: { sesion: string; pedido: string; mesa: string; qr: string }[] = [];
const rutas: string[] = [];
let numeroMesa = 900;

function exigir<T>({ data, error }: { data: T | null; error: { message: string } | null }): NonNullable<T> {
  if (error || data == null) throw new Error(error?.message ?? "Sin datos");
  return data;
}
const numero = () => String(10_000_000 + Math.floor(Math.random() * 89_999_999)); // 8 dígitos, distinto por corrida

async function prepararRestaurante(id: string) {
  const original = exigir(await admin.from("restaurants").select("wallet_holder_name").eq("id", id).single<{ wallet_holder_name: string | null }>());
  const cambio = await admin.from("restaurants").update({ wallet_holder_name: "Titular prueba US-166" }).eq("id", id);
  if (cambio.error) throw cambio.error;
  const sucursal = exigir(await admin.from("branches").insert({ restaurant_id: id, name: `US-166 ${crypto.randomUUID()}`, active: true }).select("id").single<{ id: string }>()).id;
  const categoria = exigir(await admin.from("categories").select("id").eq("restaurant_id", id).limit(1).single<{ id: string }>()).id;
  const producto = exigir(await admin.from("products").insert({ restaurant_id: id, category_id: categoria, name: `US-166 ${crypto.randomUUID()}`, price: 10, active: true, available: true }).select("id").single<{ id: string }>()).id;
  restaurantes.set(id, { id, sucursal, producto, original });
}

async function crearCuenta(restaurante: string) {
  const r = restaurantes.get(restaurante)!;
  const mesa = exigir(await admin.from("dining_tables").insert({ restaurant_id: restaurante, branch_id: r.sucursal, number: numeroMesa++, active: true }).select("id").single<{ id: string }>()).id;
  const sesion = exigir(await admin.from("table_sessions").insert({ restaurant_id: restaurante, branch_id: r.sucursal, dining_table_id: mesa, opened_by: usuarioCaja }).select("id").single<{ id: string }>()).id;
  const qr = exigir(await admin.from("qr_codes").insert({ restaurant_id: restaurante, branch_id: r.sucursal, dining_table_id: mesa, purpose: "DINE_IN", token_hash: (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", "") }).select("id").single<{ id: string }>()).id;
  const registro = exigir(await admin.rpc("registrar_pedido_cliente", { p_qr_code_id: qr, p_idempotency_key: crypto.randomUUID(), p_items: [{ productoId: r.producto, cantidad: 1 }], p_modality: "DINE_IN", p_customer_name: null, p_customer_phone: null, p_alergia_respuesta: "NONE", p_alergenos: [], p_alergia_detalle: null }).single<{ pedido_id: string }>());
  const cuenta = { mesa, sesion, qr, pedido: registro.pedido_id };
  cuentas.push(cuenta);
  return cuenta;
}

async function capturaEn(restaurante: string) {
  const cuenta = await crearCuenta(restaurante);
  const ruta = `${restaurante}/${crypto.randomUUID()}.jpg`;
  rutas.push(ruta);
  const subida = await admin.storage.from("capturas-pago").upload(ruta, new Uint8Array([255, 216, 255, 224, 0, 0, 255, 217]), { contentType: "image/jpeg" });
  if (subida.error) throw subida.error;
  const fila = exigir(await admin.rpc("registrar_pago_captura", {
    p_sesion_id: cuenta.sesion, p_pedido_id: null, p_clave: crypto.randomUUID(), p_wallet: "YAPE", p_monto: 10,
    p_storage_path: ruta, p_sha256: (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", ""),
  }).single<{ captura_id: string }>());
  return { id: fila.captura_id, cuenta };
}

const verificar = (cliente: SupabaseClient, id: string, resultado: string, numeroOperacion: string | null) =>
  cliente.rpc("verificar_pago_captura", {
    p_captura_id: id, p_resultado: resultado, p_monto_recibido: null,
    p_motivo: resultado === "NOT_RECEIVED" ? "No figura el ingreso en la billetera" : null,
    p_numero_operacion: numeroOperacion,
  });

async function referenciaDe(sesion: string) {
  return exigir(await admin.from("payments").select("reference,status").eq("table_session_id", sesion).single<{ reference: string | null; status: string }>());
}

describe.skipIf(!local)("US-166: n.º de operación único por restaurante (solo Supabase local)", () => {
  beforeAll(async () => {
    const { NEXT_PUBLIC_SUPABASE_ANON_KEY: publica, SUPABASE_SERVICE_ROLE_KEY: servicio, DEMO_PASSWORD: password } = process.env;
    if (!publica || !servicio || !password) throw new Error("Falta configuración local.");
    const cliente = (key: string) => createClient(url!, key, { auth: { persistSession: false, autoRefreshToken: false } });
    admin = cliente(servicio);
    anon = cliente(publica);
    async function iniciar(email: string) {
      const c = cliente(publica!);
      const { error } = await c.auth.signInWithPassword({ email, password: password! });
      if (error) throw error;
      return c;
    }
    caja = await iniciar("caja@demo.altoque.pe");
    dueno2 = await iniciar("dueno@polleria.demo");
    mesero = await iniciar("mesero@demo.altoque.pe");
    dueno = await iniciar("dueno@demo.altoque.pe"); // OWNER de la Cevichería
    adminDemo = await iniciar("admin@demo.altoque.pe"); // ADMIN de la Cevichería

    const correo = `us166-admin-${crypto.randomUUID()}@prueba.local`;
    const creado = await admin.auth.admin.createUser({ email: correo, password: password!, email_confirm: true });
    if (creado.error || !creado.data.user) throw creado.error ?? new Error("No se creó el ADMIN temporal.");
    adminPolleriaId = creado.data.user.id;
    const perfil = await admin.from("users").upsert({ id: adminPolleriaId, full_name: "Admin temporal US-166" });
    if (perfil.error) throw perfil.error;
    const rol = exigir(await admin.from("roles").select("id").eq("code", "ADMIN").single<{ id: number }>()).id;
    const membresia = await admin.from("staff_memberships").insert({ user_id: adminPolleriaId, restaurant_id: POLLERIA, role_id: rol, active: true });
    if (membresia.error) throw membresia.error;
    adminPolleria = await iniciar(correo);
    usuarioCaja = (await caja.auth.getUser()).data.user!.id;
    await prepararRestaurante(CEVICHERIA);
    await prepararRestaurante(POLLERIA);
  }, 60_000);

  afterAll(async () => {
    if (!admin) return;
    const errores: string[] = [];
    const revisar = (r: { error: { message: string } | null }) => { if (r.error) errores.push(r.error.message); };
    try {
      if (rutas.length) revisar(await admin.storage.from("capturas-pago").remove(rutas));
      for (const c of cuentas) {
        revisar(await admin.from("receipts").delete().eq("table_session_id", c.sesion));
        revisar(await admin.from("payments").delete().eq("table_session_id", c.sesion));
        revisar(await admin.from("order_items").delete().eq("order_id", c.pedido));
        revisar(await admin.from("orders").delete().eq("id", c.pedido));
        revisar(await admin.from("qr_codes").delete().eq("id", c.qr));
        revisar(await admin.from("table_sessions").delete().eq("id", c.sesion));
        revisar(await admin.from("dining_tables").delete().eq("id", c.mesa));
      }
      for (const r of restaurantes.values()) {
        revisar(await admin.from("product_daily_stock").delete().eq("product_id", r.producto));
        revisar(await admin.from("products").delete().eq("id", r.producto));
        revisar(await admin.from("branches").delete().eq("id", r.sucursal));
        revisar(await admin.from("restaurants").update(r.original).eq("id", r.id));
      }
    } finally {
      await Promise.all([caja, dueno2, mesero, dueno, adminDemo, adminPolleria].filter(Boolean).map((c) => c.auth.signOut({ scope: "local" })));
      if (adminPolleriaId) {
        revisar(await admin.from("staff_memberships").delete().eq("user_id", adminPolleriaId));
        revisar(await admin.from("users").delete().eq("id", adminPolleriaId));
        const borrado = await admin.auth.admin.deleteUser(adminPolleriaId);
        if (borrado.error) errores.push(borrado.error.message);
      }
    }
    if (errores.length) throw new Error(errores.join("\n"));
  }, 60_000);

  it("guarda el n.º normalizado en payments.reference y rechaza el mismo n.º en otro Yape del restaurante", async () => {
    const n = numero();
    const primera = await capturaEn(CEVICHERIA);
    expect((await verificar(caja, primera.id, "COMPLETE", `${n.slice(0, 4)}-${n.slice(4)}`)).error).toBeNull();
    expect(await referenciaDe(primera.cuenta.sesion)).toEqual({ reference: n, status: "CONFIRMED" });

    const segunda = await capturaEn(CEVICHERIA);
    const repetida = await verificar(caja, segunda.id, "COMPLETE", n);
    expect(repetida.error?.message).toBe("OPERACION_DUPLICADA");
    expect(await referenciaDe(segunda.cuenta.sesion)).toEqual({ reference: null, status: "PENDING" }); // nada cambió

    // También el Yape registrado a mano (US-023) choca con el mismo n.º.
    const manual = await crearCuenta(CEVICHERIA);
    const yape = await caja.rpc("registrar_pago", {
      p_sesion_id: manual.sesion, p_pedido_id: null, p_metodo: "YAPE", p_monto: "5.00", p_recibido: null,
      p_referencia: n, p_aprobado: null, p_clave: crypto.randomUUID(), p_receipt_email: null,
    });
    expect(yape.error?.message).toContain("OPERACION_DUPLICADA");
  }, 60_000);

  it("en restaurantes distintos el mismo n.º se permite", async () => {
    const n = numero();
    const enCevicheria = await capturaEn(CEVICHERIA);
    expect((await verificar(caja, enCevicheria.id, "COMPLETE", n)).error).toBeNull();
    const enPolleria = await capturaEn(POLLERIA);
    expect((await verificar(dueno2, enPolleria.id, "COMPLETE", n)).error).toBeNull();
    expect((await referenciaDe(enPolleria.cuenta.sesion)).reference).toBe(n);
  }, 60_000);

  it("el cliente de servicio guarda directo un Yape con referencia sin error (el índice usa una función con permiso)", async () => {
    const cuenta = await crearCuenta(CEVICHERIA);
    const insertado = await admin.from("payments").insert({
      restaurant_id: CEVICHERIA, table_session_id: cuenta.sesion, method: "YAPE", status: "PENDING", amount: 1,
      reference: numero(), idempotency_key: crypto.randomUUID(), created_by: usuarioCaja,
    });
    expect(insertado.error).toBeNull();
  }, 60_000);

  it("un pago FAILED con ese n.º no bloquea", async () => {
    const n = numero();
    const rechazado = await crearCuenta(CEVICHERIA);
    const insertado = await admin.from("payments").insert({
      restaurant_id: CEVICHERIA, table_session_id: rechazado.sesion, method: "YAPE", status: "FAILED", amount: 10,
      reference: n, idempotency_key: crypto.randomUUID(), created_by: usuarioCaja,
    });
    expect(insertado.error).toBeNull();
    const captura = await capturaEn(CEVICHERIA);
    expect((await verificar(caja, captura.id, "COMPLETE", n)).error).toBeNull();
  }, 60_000);

  it("«No llegó» no exige n.º; un n.º mal escrito al confirmar se rechaza", async () => {
    const noLlego = await capturaEn(CEVICHERIA);
    expect((await verificar(caja, noLlego.id, "NOT_RECEIVED", null)).error).toBeNull();
    expect(await referenciaDe(noLlego.cuenta.sesion)).toEqual({ reference: null, status: "FAILED" });
    const mal = await capturaEn(CEVICHERIA);
    expect((await verificar(caja, mal.id, "COMPLETE", "12AB34")).error?.message).toBe("INVALID_OPERATION_NUMBER");
    expect((await verificar(caja, mal.id, "COMPLETE", "1234567890123")).error?.message).toBe("INVALID_OPERATION_NUMBER");
  }, 60_000);

  // US-166 amplía la función de US-106 (solo CASHIER) a OWNER y ADMIN, igual que verificar_pago (US-105).
  it("OWNER y ADMIN del mismo restaurante sí pueden confirmar una captura", async () => {
    const delDueno = await capturaEn(CEVICHERIA);
    expect((await verificar(dueno, delDueno.id, "COMPLETE", numero())).error).toBeNull();
    expect((await referenciaDe(delDueno.cuenta.sesion)).status).toBe("CONFIRMED");
    const delAdmin = await capturaEn(CEVICHERIA);
    expect((await verificar(adminDemo, delAdmin.id, "COMPLETE", numero())).error).toBeNull();
    expect((await referenciaDe(delAdmin.cuenta.sesion)).status).toBe("CONFIRMED");
  }, 60_000);

  it("ADMIN de otro restaurante no puede confirmar la captura", async () => {
    const captura = await capturaEn(CEVICHERIA);
    expect((await verificar(adminPolleria, captura.id, "COMPLETE", numero())).error?.message).toBe("FORBIDDEN");
    expect(await referenciaDe(captura.cuenta.sesion)).toEqual({ reference: null, status: "PENDING" });
  }, 60_000);

  it("CASHIER puede llamar a la función; el mesero, el dueño de otro restaurante y anon no", async () => {
    const captura = await capturaEn(CEVICHERIA);
    expect((await verificar(mesero, captura.id, "COMPLETE", numero())).error?.message).toBe("FORBIDDEN");
    expect((await verificar(dueno2, captura.id, "COMPLETE", numero())).error?.message).toBe("FORBIDDEN");
    expect((await verificar(anon, captura.id, "COMPLETE", numero())).error).not.toBeNull();
    expect((await verificar(caja, captura.id, "COMPLETE", numero())).error).toBeNull();
  }, 60_000);

  // Revisión Sprint 12: el verificador con IA pregunta con us166_operacion_usada (misma normalización que la base).
  it("us166_operacion_usada: «1234-5678» guardado a mano = «12345678» y « 12 345 678 »; solo su restaurante", async () => {
    const n = numero();
    const cuenta = await crearCuenta(CEVICHERIA);
    const pago = exigir(await admin.from("payments").insert({
      restaurant_id: CEVICHERIA, table_session_id: cuenta.sesion, method: "YAPE", status: "PENDING", amount: 10,
      reference: `${n.slice(0, 4)}-${n.slice(4)}`, idempotency_key: crypto.randomUUID(), created_by: usuarioCaja,
    }).select("id").single<{ id: string }>()).id;
    const usada = (cliente: SupabaseClient, numeroOperacion: string, restaurante = CEVICHERIA, excluir: string | null = null) =>
      cliente.rpc("us166_operacion_usada", { p_restaurante: restaurante, p_numero: numeroOperacion, p_excluir: excluir });

    for (const variante of [n, ` ${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)} `, `${n.slice(0, 4)}-${n.slice(4)}`]) {
      const r = await usada(caja, variante);
      expect(r.error).toBeNull();
      expect(r.data, variante).toBe(true);
    }
    expect((await usada(dueno, n)).data).toBe(true); // OWNER y ADMIN también (verifican pagos)
    expect((await usada(adminDemo, n)).data).toBe(true);
    expect((await usada(caja, n, CEVICHERIA, pago)).data).toBe(false); // el mismo pago no cuenta
    expect((await usada(caja, numero())).data).toBe(false);

    // Rechazado (FAILED) ya no bloquea.
    expect((await admin.from("payments").update({ status: "FAILED" }).eq("id", pago)).error).toBeNull();
    expect((await usada(caja, n)).data).toBe(false);

    // Otros roles u otro restaurante: no pueden preguntar.
    expect((await usada(mesero, n)).error?.message).toBe("FORBIDDEN");
    expect((await usada(dueno2, n)).error?.message).toBe("FORBIDDEN");
    expect((await usada(anon, n)).error).not.toBeNull();
    expect((await usada(dueno2, n, POLLERIA)).data).toBe(false);
  }, 60_000);
});
