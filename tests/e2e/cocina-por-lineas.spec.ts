import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect } from "@playwright/test";
import { MESA_NUMERO, RESTAURANTE, cerrarMesa, test } from "./ayuda";
import { cuentaPropia, pagarEfectivo, prepararRecuperacion, saldoVisible } from "./pago-ayuda";
import { StockPrueba } from "../soporte/stock-prueba";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const local = !!url && ["127.0.0.1", "localhost"].includes(new URL(url).hostname);

test("US-164: cocina marca el ceviche y el mesero recibe el aviso en vivo", async ({ pedido }) => {
  test.skip(!local, "Solo Supabase local");
  const stock = new StockPrueba(RESTAURANTE);
  pedido.alLimpiar(() => stock.restaurar());
  prepararRecuperacion(pedido);
  await pedido.abrirMesa();
  const { data: sesion, error: errorSesion } = await pedido.admin.from("table_sessions")
    .select("branch_id,dining_table_id,dining_tables!inner(number)").eq("restaurant_id", RESTAURANTE)
    .eq("dining_tables.number", MESA_NUMERO).is("closed_at", null).single();
  expect(errorSesion).toBeNull();
  const ceviche = "Ceviche clásico";
  const fondo = "Chicharrón de pescado";
  const { data: productos, error: errorProductos } = await pedido.admin.from("products").select("id,name")
    .eq("restaurant_id", RESTAURANTE).in("name", [ceviche, fondo]);
  expect(errorProductos).toBeNull();
  expect(productos).toHaveLength(2);
  for (const producto of productos!) await stock.preparar(producto.id, 1);
  const meseroApi = await pedido.api("mesero");
  const registro = await meseroApi.rpc("registrar_pedido_mesero", {
    p_restaurant_id: RESTAURANTE, p_modality: "DINE_IN",
    p_dining_table_id: sesion!.dining_table_id, p_branch_id: sesion!.branch_id,
    p_idempotency_key: randomUUID(),
    p_items: productos!.map((p) => ({ productoId: p.id, cantidad: 1, observacion: pedido.marca })),
  });
  expect(registro.error).toBeNull();
  const propio = await cuentaPropia(pedido);
  const caja = await pedido.staff("caja");
  await caja.goto(propio.ruta);
  await pagarEfectivo(caja, await saldoVisible(caja));
  const linea = await pedido.admin.from("order_items").select("id").eq("order_id", propio.id)
    .eq("product_name", ceviche).single();
  expect(linea.error).toBeNull();
  const rpc = { p_linea_id: linea.data!.id };
  const cocinaApi = await pedido.api("cocina");
  expect((await cocinaApi.rpc("cambiar_estado_linea_cocina", { ...rpc, p_estado: "DELIVERED" })).error?.message).toBe("FORBIDDEN");
  expect((await meseroApi.rpc("cambiar_estado_linea_cocina", { ...rpc, p_estado: "READY" })).error?.message).toBe("FORBIDDEN");
  const otro = createClient(url!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const login = await otro.auth.signInWithPassword({ email: "dueno@polleria.demo", password: process.env.DEMO_PASSWORD! });
  expect(login.error).toBeNull();
  expect((await otro.rpc("cambiar_estado_linea_cocina", { ...rpc, p_estado: "READY" })).error?.message).toBe("FORBIDDEN");
  await otro.auth.signOut({ scope: "local" });

  const cocina = await pedido.staff("cocina");
  const mesero = await pedido.staff("mesero");
  // Posterga la actualización de respaldo para comprobar el aviso de Realtime.
  await mesero.addInitScript(() => {
    window.setInterval = new Proxy(window.setInterval, {
      apply(funcion, contexto, argumentos) {
        if (argumentos[1] === 10_000) argumentos[1] = 600_000;
        return Reflect.apply(funcion, contexto, argumentos);
      },
    });
  });
  await cocina.goto("/cocina");
  await mesero.goto("/mesero");
  await expect(mesero.getByText("Avisos en vivo conectados.")).toBeVisible();
  const aviso = mesero.getByText(`Mesa ${MESA_NUMERO}: ${ceviche} listo para llevar`, { exact: true });
  await expect(aviso).toHaveCount(0);
  const tarjeta = cocina.getByRole("article").filter({ has: cocina.getByRole("button", {
    name: `Marcar listo el pedido N.º ${propio.daily_number}`, exact: true,
  }) });
  await tarjeta.getByRole("button", { name: `Marcar listo ${ceviche}` }).click();
  await expect.poll(async () => {
    const estado = await pedido.admin.from("order_items").select("status").eq("id", rpc.p_linea_id).single();
    return estado.data?.status;
  }).toBe("READY");
  await expect(aviso).toBeVisible();
  expect((await cuentaPropia(pedido)).status).toBe("IN_PROGRESS");
  await mesero.goto(`/mesero/pedidos/${propio.id}`);
  await mesero.getByRole("button", { name: `Entregar ${ceviche}` }).click();
  await expect.poll(async () => {
    const estado = await pedido.admin.from("order_items").select("status").eq("id", rpc.p_linea_id).single();
    return estado.data?.status;
  }).toBe("DELIVERED");
  const cajaApi = await pedido.api("caja");
  const cierre = await cajaApi.rpc("cerrar_cuenta", { p_sesion_id: propio.table_session_id, p_pedido_id: null, p_motivo: null });
  expect(cierre.error?.message).toBe("PEDIDOS_SIN_ENTREGAR");
  expect((await cuentaPropia(pedido)).status).toBe("IN_PROGRESS");
  await tarjeta.getByRole("button", { name: `Marcar listo ${fondo}` }).click();
  await expect.poll(async () => (await cuentaPropia(pedido)).status).toBe("READY");
  await mesero.getByRole("button", { name: "Entregar todo", exact: true }).click();
  await expect.poll(async () => (await cuentaPropia(pedido)).status).toBe("DELIVERED");
  await mesero.goto("/mesero");
  await cerrarMesa(mesero, propio.table_session_id!);
});
