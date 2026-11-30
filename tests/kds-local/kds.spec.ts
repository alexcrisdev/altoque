import { test, expect } from "@playwright/test";
import type {} from "./acciones";

const activarAudio = "Toca aquí para activar la lectura y el sonido";

test("mejoras de cocina · se puede marcar y deshacer la preparación por plato", async ({ page }) => {
  function prepararPedidoPorPlatos() {
    const pedido = window.kds.pedidos[0];
    pedido.porLineas = true;
    pedido.items = [
      { id: "ceviche", nombre: "Ceviche de prueba", cantidad: 1, observacion: null, estado: "PENDING" },
      { id: "lomo", nombre: "Lomo de prueba", cantidad: 1, observacion: null, estado: "PENDING" },
    ];
    window.dispatchEvent(new Event("online"));
  }
  await page.goto("/tests/kds-local/index.html");
  await page.getByRole("button", { name: activarAudio }).click();
  await page.evaluate(prepararPedidoPorPlatos);
  const listo = page.getByRole("button", { name: "Marcar listo Ceviche de prueba" });
  await expect(listo).toBeVisible();
  const voz = page.getByRole("region", { name: "Cocina por voz" });
  await voz.getByLabel("Comando de cocina").fill("Mesa 3, ceviche listo");
  await voz.getByRole("button", { name: "Buscar pedido" }).click();
  await voz.getByRole("button", { name: /¿Marcar listo Ceviche de prueba/ }).click();
  const deshacer = page.getByRole("button", { name: "Deshacer Ceviche de prueba" });
  await expect(deshacer).toBeVisible();
  await expect(page.getByRole("button", { name: "Marcar listo Lomo de prueba" })).toBeVisible();
  if (process.env.KDS_CAPTURAR_MEJORAS === "1") {
    const enfocarTarjeta = () => deshacer.evaluate((boton) => boton.closest("article")?.scrollIntoView({ block: "start" }));
    await enfocarTarjeta();
    await page.screenshot({ path: "docs/pruebas/evidencias/us164-platos-escritorio.png" });
    await page.setViewportSize({ width: 360, height: 800 });
    await enfocarTarjeta();
    await page.screenshot({ path: "docs/pruebas/evidencias/us164-platos-360px.png" });
  }
  await deshacer.click();
  await expect(listo).toBeVisible();
  if (process.env.KDS_CAPTURAR_MEJORAS === "1") {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/tests/kds-local/index.html?modo=tv");
    await page.getByRole("button", { name: activarAudio }).click();
    await page.evaluate(prepararPedidoPorPlatos);
    const ceviche = page.getByText("1 × Ceviche de prueba", { exact: true });
    await expect(ceviche).toBeVisible();
    await ceviche.evaluate((plato) => plato.closest("article")?.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: "docs/pruebas/evidencias/us164-platos-tv.png" });
  }
});

test("mejoras de cocina · para llevar conserva una sola acción para el pedido", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html");
  await page.getByRole("button", { name: activarAudio }).click();
  await page.evaluate(() => {
    const pedido = window.kds.pedidos.find((p) => p.numero === 10)!;
    pedido.modalidad = "TAKEAWAY";
    pedido.mesaNumero = null;
    pedido.items = [
      { id: "para-llevar-ceviche", nombre: "Ceviche para llevar", cantidad: 1, observacion: null, estado: "PENDING" },
      { id: "para-llevar-lomo", nombre: "Lomo para llevar", cantidad: 1, observacion: null, estado: "PENDING" },
    ];
    window.dispatchEvent(new Event("online"));
  });
  const pedido = page.getByRole("button", { name: "Marcar listo el pedido N.º 10", exact: true });
  await expect(pedido).toContainText("Ceviche para llevar");
  await expect(pedido).toContainText("Lomo para llevar");
  await expect(page.getByRole("button", { name: "Marcar listo Ceviche para llevar" })).toHaveCount(0);
  await pedido.click();
  await expect(page.getByRole("region", { name: "Listos" })).toContainText("Lomo para llevar");
});

test("mejoras de cocina · el KDS excluye bebidas envasadas", async ({ page }) => {
  function prepararPedidoMixto() {
    const bebida = { nombre: "Inca Kola 500 ml", cantidad: 2, observacion: null, requires_preparation: false };
    const pedido = window.kds.pedidos.find((p) => p.numero === 1)!;
    pedido.items = [{ ...pedido.items[0], nombre: "Ceviche mixto" }, bebida];
    const soloBebida = window.kds.pedidos.find((p) => p.numero === 2)!;
    soloBebida.items = [bebida];
    soloBebida.estado = "READY";
    window.dispatchEvent(new Event("online"));
  }
  await page.goto("/tests/kds-local/index.html");
  await page.getByRole("button", { name: activarAudio }).click();
  await page.evaluate(prepararPedidoMixto);
  const resumen = page.getByRole("region", { name: "Resumen pendiente" });
  await expect(resumen).toContainText("Ceviche mixto");
  await expect(page.getByText("Inca Kola 500 ml")).toHaveCount(0);
  await expect(page.getByText("Pedido N.º 2", { exact: true })).toHaveCount(0);
  if (process.env.KDS_CAPTURAR_MEJORAS === "1") {
    await page.screenshot({ path: "docs/pruebas/evidencias/us165-sin-envasados-escritorio.png" });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.screenshot({ path: "docs/pruebas/evidencias/us165-sin-envasados-360px.png" });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/tests/kds-local/index.html?modo=tv");
    await page.getByRole("button", { name: activarAudio }).click();
    await page.evaluate(prepararPedidoMixto);
    await expect(resumen).toContainText("Ceviche mixto");
    await page.screenshot({ path: "docs/pruebas/evidencias/us165-sin-envasados-tv.png" });
  }
});

test("mejoras de cocina · aviso de audio en escritorio, móvil y TV", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html");
  const aviso = page.getByRole("button", { name: activarAudio });
  await expect(aviso).toBeVisible();
  if (process.env.KDS_CAPTURAR_MEJORAS === "1") {
    await page.screenshot({ path: "docs/pruebas/evidencias/us165-activar-audio-escritorio.png" });
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(aviso).toBeVisible();
  if (process.env.KDS_CAPTURAR_MEJORAS === "1") {
    await page.screenshot({ path: "docs/pruebas/evidencias/us165-activar-audio-360px.png" });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/tests/kds-local/index.html?modo=tv");
  await expect(aviso).toBeVisible();
  if (process.env.KDS_CAPTURAR_MEJORAS === "1") {
    await page.screenshot({ path: "docs/pruebas/evidencias/us165-activar-audio-tv.png" });
  }
  await aviso.click();
  await expect(aviso).toHaveCount(0);
});

test("US-165 anuncia el pedido una vez, agrupa y conserva el silencio", async ({ page }) => {
  await page.addInitScript(() => {
    const leidos: { texto: string; idioma: string }[] = [];
    Object.defineProperty(window, "speechSynthesis", { value: {
      getVoices: () => [], cancel() {},
      speak(anuncio: SpeechSynthesisUtterance) { leidos.push({ texto: anuncio.text, idioma: anuncio.lang }); },
    } });
    Object.defineProperty(window, "pedidosLeidos", { value: leidos });
  });
  await page.goto("/tests/kds-local/index.html");
  await page.getByRole("button", { name: "Activar lectura de pedidos" }).click();
  await page.reload();
  const aviso = page.getByRole("button", { name: activarAudio, exact: true });
  await expect(aviso).toBeVisible();
  await page.evaluate(() => {
    const original = window.kds.pedidos[0];
    original.items[0].observacion = null;
    window.kds.pedidos.push({
      ...original, id: "pedido-nuevo", numero: 11, creadoEn: new Date().toISOString(),
      alergia: { respuesta: "YES", alergenos: ["MARISCOS"], detalle: null },
    });
    window.dispatchEvent(new Event("online"));
  });
  const leidos = () => page.evaluate(() => (window as unknown as { pedidosLeidos: unknown[] }).pedidosLeidos);
  await expect(page.getByRole("button", { name: "Marcar listo el pedido N.º 11", exact: true })).toBeVisible();
  expect(await leidos()).toHaveLength(0);
  await aviso.click();
  await expect(aviso).toHaveCount(0);
  await expect.poll(leidos, { timeout: 10_000 }).toEqual([{ idioma: "es-PE", texto: "Nuevo: Mesa 3, 2 de Ceviche clásico. Atención, alergia a Mariscos." }]);
  await expect(page.getByRole("region", { name: "Resumen pendiente" })).toContainText("Hay 2 porciones pendientes de Ceviche clásico");
  const consultas = await page.evaluate(() => window.kds.consultas);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => page.evaluate(() => window.kds.consultas)).toBeGreaterThan(consultas);
  expect(await leidos()).toHaveLength(1);
  await page.getByRole("button", { name: "Silenciar lectura de pedidos" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Activar lectura de pedidos" })).toBeVisible();
});

test("US-164 dicta, elige y confirma, con texto de respaldo para Toqui simulado", async ({ page }) => {
  await page.addInitScript(() => {
    class MicrofonoSimulado {
      lang = "";
      onresult?: (evento: { results: { transcript: string }[][] }) => void;
      onend?: () => void;
      start() { setTimeout(() => {
        this.onresult?.({ results: [[{ transcript: "Mesa tres listo" }]] });
        this.onend?.();
      }); }
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { value: MicrofonoSimulado });
  });
  await page.goto("/tests/kds-local/index.html");
  const voz = page.getByRole("region", { name: "Cocina por voz" });
  await voz.getByRole("button", { name: "Dictar comando" }).click();
  await expect(voz.getByText("¿Cuál de estos pedidos quieres marcar listo?")).toBeVisible();
  await voz.getByRole("button", { name: /Elegir pedido N.º 2 de Mesa 3/ }).click();
  await voz.getByRole("button", { name: "Cancelar" }).click();
  expect(await page.evaluate(() => window.kds.llamadas)).toHaveLength(0);
  await voz.getByLabel("Comando de cocina").fill("Terminé de preparar el pedido número 2");
  await voz.getByRole("button", { name: "Buscar pedido" }).click();
  const confirmar = voz.getByRole("button", { name: "¿Marcar listo el pedido N.º 2 de Mesa 3?" });
  await expect(confirmar).toBeVisible();
  expect(await page.evaluate(() => window.kds.llamadas)).toHaveLength(0);
  if (process.env.KDS_CAPTURAR_VOZ === "1") {
    await page.screenshot({ path: "docs/pruebas/evidencias/us164-simulada-escritorio.png" });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.screenshot({ path: "docs/pruebas/evidencias/us164-simulada-360px.png" });
  }
  await confirmar.click();
  await expect(page.getByRole("region", { name: "Listos", exact: true })).toContainText("Pedido N.º 2");
  expect(await page.evaluate(() => window.kds.llamadas)).toHaveLength(1);
});

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await page.addInitScript(() => {
    class AudioSimulado {
      state = "running"; currentTime = 0; destination = {};
      async resume() {} async close() {}
      createOscillator() { return { frequency: { value: 0 }, connect() {}, disconnect() {}, start() { window.kds.tonos++; }, stop() {} }; }
      createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
    }
    Object.defineProperty(window, "AudioContext", { value: AudioSimulado });
  });
});

for (let numero = 1; numero <= 9; numero++) {
  test(`tecla ${numero} marca la tarjeta numerada y 0 deshace`, async ({ page }) => {
    await page.goto("/tests/kds-local/index.html");
    await expect(page.getByRole("button", { name: `Marcar listo el pedido N.º ${numero}`, exact: true })).toBeVisible();
    await page.keyboard.press(String(numero));
    await expect(page.getByRole("region", { name: "Listos", exact: true })).toContainText(`Pedido N.º ${numero}`);
    await page.keyboard.press("0");
    await expect(page.getByRole("button", { name: `Marcar listo el pedido N.º ${numero}`, exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.kds.llamadas.map((c) => c.deshacer))).toEqual([false, true]);
    await page.keyboard.press(`Numpad${numero}`);
    await expect(page.getByRole("region", { name: "Listos", exact: true })).toContainText(`Pedido N.º ${numero}`);
    await page.keyboard.press("Numpad0");
    await expect(page.getByRole("button", { name: `Marcar listo el pedido N.º ${numero}`, exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.kds.llamadas.map((c) => c.deshacer))).toEqual([false, true, false, true]);
  });
}

test("resumen, FIFO, observaciones y alérgenos; clic de tarjeta sin confirmación", async ({ page }) => {
  let dialogos = 0;
  page.on("dialog", async (dialogo) => { dialogos++; await dialogo.dismiss(); });
  await page.goto("/tests/kds-local/index.html");
  await expect(page.getByRole("region", { name: "Resumen pendiente" })).toContainText("20× Ceviche clásico");
  const primero = page.getByRole("button", { name: /Marcar listo/ }).first();
  await expect(primero).toContainText("Pedido N.º 1");
  await expect(primero).toContainText("Observación: Sin ají");
  await expect(primero).toContainText("Alérgenos: Pescado");
  await expect(primero.locator("time")).toHaveAttribute("datetime", /T/);
  await expect(primero).toContainText("Llegó a las");
  await primero.click();
  await expect(page.getByRole("region", { name: "Listos", exact: true })).toContainText("Pedido N.º 1");
  expect(dialogos).toBe(0);
  await expect(page.getByRole("status").filter({ hasText: "marcado como Listo" })).toContainText("Pedido N.º 1");
});

test("las teclas no cambian de pedido hasta reasignarlas expresamente", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html");
  const segundo = page.getByRole("button", { name: "Marcar listo el pedido N.º 2", exact: true });
  await expect(segundo).toContainText("Tecla 2");
  await page.keyboard.press("1");
  await expect(page.getByRole("region", { name: "Listos", exact: true })).toContainText("Pedido N.º 1");
  await expect(segundo).toContainText("Tecla 2");
  await page.keyboard.press("1");
  expect(await page.evaluate(() => window.kds.llamadas.length)).toBe(1);
  await page.getByRole("button", { name: "Reasignar teclas 1–9" }).click();
  await expect(segundo).toContainText("Tecla 1");
  await page.keyboard.press("1"); // El foco sigue en el botón: no activar otro pedido.
  expect(await page.evaluate(() => window.kds.llamadas.length)).toBe(1);
  await page.getByRole("heading", { name: "Falta preparar" }).click();
  await page.keyboard.press("1");
  await expect(page.getByRole("region", { name: "Listos", exact: true })).toContainText("Pedido N.º 2");
});

test("doble clic y repetición de tecla no duplican la escritura", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html");
  await page.getByRole("button", { name: "Marcar listo el pedido N.º 1", exact: true }).dblclick();
  await expect(page.getByRole("region", { name: "Listos", exact: true })).toContainText("Pedido N.º 1");
  await page.getByRole("heading", { name: "Falta preparar" }).click();
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "2", code: "Digit2", repeat: true })));
  expect(await page.evaluate(() => window.kds.llamadas.length)).toBe(1);
});

test("teclado numérico, edición y vencimiento de Deshacer", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html");
  await page.getByLabel("Observación de prueba").first().fill("1234567890");
  expect(await page.evaluate(() => window.kds.llamadas)).toHaveLength(0);
  await page.getByRole("heading", { name: "Falta preparar" }).click();
  await page.keyboard.press("Numpad1");
  await expect(page.getByRole("button", { name: /Deshacer el pedido/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Deshacer el pedido/ })).toHaveCount(0, { timeout: 7000 });
  await page.keyboard.press("Numpad0");
  expect(await page.evaluate(() => window.kds.llamadas)).toHaveLength(1);
});

test("pedidos nuevos suenan una vez, cancelados parpadean y entregados desaparecen", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html");
  await page.getByRole("button", { name: activarAudio }).click();
  await page.evaluate(() => {
    const nuevo = structuredClone(window.kds.pedidos[0]);
    nuevo.id = "nuevo"; nuevo.numero = 11; nuevo.creadoEn = new Date().toISOString();
    window.kds.pedidos.push(nuevo);
    window.kds.pedidos.find((p) => p.numero === 1)!.estado = "CANCELLED";
    window.kds.pedidos.find((p) => p.numero === 2)!.estado = "DELIVERED";
  });
  await expect(page.getByRole("button", { name: "Marcar listo el pedido N.º 11", exact: true })).toBeVisible({ timeout: 7000 });
  const cancelado = page.getByRole("alert").filter({ hasText: "Pedido N.º 1 cancelado" });
  await expect(cancelado).toHaveClass(/animate-pulse/);
  await expect(page.getByRole("button", { name: "Marcar listo el pedido N.º 2", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => window.kds.tonos)).toBe(1);
  await expect(cancelado).toHaveCount(0, { timeout: 7000 });
  expect(await page.evaluate(() => window.kds.tonos)).toBe(1);
});

test("modo TV solo permite activar el audio y no acepta atajos", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html?modo=tv");
  await expect(page.getByText("Modo TV", { exact: false })).toBeVisible();
  await expect(page.getByRole("button")).toHaveCount(1);
  await page.getByRole("button", { name: activarAudio }).click();
  await expect(page.getByRole("button")).toHaveCount(0);
  await page.keyboard.press("1");
  await page.keyboard.press("0");
  expect(await page.evaluate(() => window.kds.llamadas)).toHaveLength(0);
});

test("columnas simultáneas en laptop y apiladas en móvil, sin desbordamiento", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html");
  const preparacion = page.getByRole("region", { name: "En preparación", exact: true });
  const listos = page.getByRole("region", { name: "Listos", exact: true });
  await expect(preparacion).toBeVisible();
  const escritorioA = (await preparacion.boundingBox())!;
  const escritorioB = (await listos.boundingBox())!;
  expect(escritorioB.x).toBeGreaterThan(escritorioA.x);
  expect(Math.abs(escritorioB.y - escritorioA.y)).toBeLessThan(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await listos.boundingBox())!.x).toBe((await preparacion.boundingBox())!.x);
  expect((await listos.boundingBox())!.y).toBeGreaterThan((await preparacion.boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("mantiene pedidos ante un error de consulta y se recupera", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html");
  await page.getByRole("button", { name: "Marcar listo el pedido N.º 1", exact: true }).waitFor();
  await page.evaluate(() => { window.kds.fallar = true; });
  await expect(page.getByRole("alert")).toContainText("Conservamos", { timeout: 7000 });
  await expect(page.getByRole("button", { name: /Marcar listo/ })).toHaveCount(10);
  await page.evaluate(() => { window.kds.fallar = false; });
  await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 7000 });
});

test("excluye ayer, aplica los tres colores y funciona sin audio", async ({ page }) => {
  await page.goto("/tests/kds-local/index.html");
  await page.getByRole("button", { name: activarAudio }).waitFor();
  await page.evaluate(() => {
    Object.defineProperty(window, "AudioContext", { value: undefined });
    const fecha = Date.now();
    window.kds.pedidos.find((p) => p.numero === 1)!.creadoEn = new Date(fecha - 86400000).toISOString();
    window.kds.pedidos.find((p) => p.numero === 2)!.creadoEn = new Date(fecha - 21 * 60000).toISOString();
    window.kds.pedidos.find((p) => p.numero === 3)!.creadoEn = new Date(fecha - 11 * 60000).toISOString();
    window.kds.pedidos.find((p) => p.numero === 4)!.creadoEn = new Date(fecha).toISOString();
  });
  await page.getByRole("button", { name: activarAudio }).click();
  await expect(page.getByRole("button", { name: "Marcar listo el pedido N.º 1", exact: true })).toHaveCount(0, { timeout: 7000 });
  await expect(page.getByRole("button", { name: "Marcar listo el pedido N.º 2", exact: true })).toHaveClass(/bg-peligro-fondo/);
  await expect(page.getByRole("button", { name: "Marcar listo el pedido N.º 3", exact: true })).toHaveClass(/bg-aviso-fondo/);
  await expect(page.getByRole("button", { name: "Marcar listo el pedido N.º 4", exact: true })).toHaveClass(/bg-exito-fondo/);
});
