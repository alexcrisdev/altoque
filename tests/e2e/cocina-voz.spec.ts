import { expect } from "@playwright/test";
import { MESA_NUMERO, cerrarMesa, test } from "./ayuda";
import { cuentaPropia, entregarPropio, pagarEfectivo, prepararRecuperacion, registrarPedidoMeseroPropio, saldoVisible } from "./pago-ayuda";

test("US-164: Toqui sugiere un pedido en modo simulado y solo lo cambia al confirmar", async ({ pedido }) => {
  prepararRecuperacion(pedido);
  await pedido.abrirMesa();
  await registrarPedidoMeseroPropio(pedido);
  const propio = await cuentaPropia(pedido);
  const cocina = await pedido.staff("cocina");
  const respuestaCocina = await cocina.goto("/cocina");
  expect(respuestaCocina?.headers()["permissions-policy"]).toContain("microphone=(self)");
  expect(await cocina.evaluate(() => {
    const pagina = document as Document & { featurePolicy?: { allowsFeature: (nombre: string) => boolean } };
    return pagina.featurePolicy?.allowsFeature("microphone");
  })).toBe(true);
  const portada = await cocina.request.get("/", { maxRedirects: 0 });
  expect(portada.headers()["permissions-policy"]).toContain("microphone=()");
  const comando = cocina.getByRole("region", { name: "Cocina por voz" });
  const confirmar = comando.getByRole("button", { name: "¿Marcar listo el pedido N.º " + propio.daily_number + " de Mesa " + MESA_NUMERO + "?" });
  await comando.getByLabel("Comando de cocina").fill("El pedido número " + propio.daily_number + " ya está listo");
  await comando.getByRole("button", { name: "Buscar pedido" }).click();
  await expect(confirmar).toBeVisible();
  await comando.getByRole("button", { name: "Cancelar", exact: true }).click();
  expect((await cuentaPropia(pedido)).status).toBe("IN_PROGRESS");

  // Esta otra frase requiere la acción de servidor. Playwright arranca con IA_SIMULADA=1.
  await comando.getByLabel("Comando de cocina").fill("Terminé de preparar el pedido número " + propio.daily_number);
  await comando.getByRole("button", { name: "Buscar pedido" }).click();
  await expect(confirmar).toBeVisible();
  expect((await cuentaPropia(pedido)).status).toBe("IN_PROGRESS");
  await confirmar.click();
  await expect.poll(async () => (await cuentaPropia(pedido)).status).toBe("READY");

  await entregarPropio(pedido);
  const caja = await pedido.staff("caja");
  await caja.goto(propio.ruta);
  await pagarEfectivo(caja, await saldoVisible(caja));
  const mesero = await pedido.staff("mesero");
  await mesero.goto("/mesero");
  await cerrarMesa(mesero, propio.table_session_id!);
});
