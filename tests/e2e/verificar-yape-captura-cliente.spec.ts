import { expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { test, MESA_NUMERO, TOKEN_MESA, prepararCarrito, confirmarYVerificar, RESTAURANTE } from "./ayuda";
import { cuentaPropia, prepararRecuperacion } from "./pago-ayuda";
import { recortarConDedo } from "./recorte-ayuda";

test.setTimeout(180_000);
test.use({ actionTimeout: 20_000 });

// US-166 (modo CAPTURA): el cliente sube su captura desde el celular; caja toca «🔍 Verificar con
// IA», la captura se abre en el recortador (sin descargarla ni subirla a mano), recorta, ve
// «Coincide» y confirma «Llegó completo» con el n.º que propuso la IA. Un segundo intento con el
// mismo n.º muestra el aviso. IA_SIMULADA=1 (nunca llama a Claude). Solo Supabase local.
test("US-166: caja verifica con IA la captura que subió el cliente y confirma «Llegó completo»", async ({ page, pedido }) => {
  expect(MESA_NUMERO, "Solo usa la mesa reservada para E2E").toBe(5);
  prepararRecuperacion(pedido);

  // La captura solo se ofrece si el restaurante tiene titular; se restaura al terminar.
  const anterior = await pedido.admin.from("restaurants").select("wallet_holder_name").eq("id", RESTAURANTE).single();
  expect(anterior.error).toBeNull();
  pedido.alLimpiar(async () => {
    const { error } = await pedido.admin.from("restaurants")
      .update({ wallet_holder_name: anterior.data!.wallet_holder_name }).eq("id", RESTAURANTE);
    expect(error).toBeNull();
  });
  expect((await pedido.admin.from("restaurants").update({ wallet_holder_name: "Titular E2E" }).eq("id", RESTAURANTE)).error).toBeNull();

  // Si la prueba falla con la captura sin verificar, caja la rechaza (corre antes que prepararRecuperacion).
  pedido.alLimpiar(async () => {
    const propio = await cuentaPropia(pedido).catch(() => null);
    if (!propio?.table_session_id) return;
    const pendientes = async () => {
      const { data, error } = await pedido.admin.from("payment_proofs").select("id")
        .eq("restaurant_id", RESTAURANTE).eq("table_session_id", propio.table_session_id!).eq("status", "PENDING");
      if (error) throw new Error("No se pudieron revisar las capturas propias.");
      return data.length;
    };
    if (await pendientes() === 0) return;
    const caja = await pedido.staff("caja");
    await caja.goto("/caja");
    const capturas = caja.getByRole("region", { name: "Capturas por verificar", exact: true });
    await capturas.getByRole("button", { name: "No llegó", exact: true }).first().click();
    await capturas.getByLabel("Motivo del rechazo (obligatorio)").fill("Limpieza de prueba E2E US-166");
    await capturas.getByRole("button", { name: "Registrar rechazo", exact: true }).click();
    await expect.poll(pendientes, { timeout: 30_000 }).toBe(0);
  });

  await pedido.abrirMesa();
  await prepararCarrito(page, TOKEN_MESA, pedido);
  await confirmarYVerificar(page, pedido);
  expect((await cuentaPropia(pedido)).status).toBe("PENDING");

  // El cliente sube DOS capturas (imágenes distintas) antes de que caja confirme: la segunda sirve
  // para probar que el mismo n.º de operación no se acepta dos veces.
  async function subirCapturaCliente() {
    // Imagen distinta en cada corrida (US-102 marca como duplicada una imagen repetida).
    const imagen = await sharp(randomBytes(120 * 240 * 3), { raw: { width: 120, height: 240, channels: 3 } }).png().toBuffer();
    await page.reload();
    await page.getByRole("button", { name: "Pagar con Yape o Plin", exact: true }).click();
    await page.getByLabel("Ya pagué → Subir captura").setInputFiles({ name: "captura.png", mimeType: "image/png", buffer: imagen });
    await page.getByRole("button", { name: "Enviar captura", exact: true }).click();
    await expect(page.getByText(/^Captura enviada\./)).toBeVisible();
  }
  await test.step("cliente: sube dos capturas desde el celular", async () => {
    await subirCapturaCliente();
    await subirCapturaCliente();
  });

  const caja = await pedido.staff("caja");
  await caja.setViewportSize({ width: 360, height: 800 });
  await caja.goto("/caja");
  const capturas = caja.getByRole("region", { name: "Capturas por verificar", exact: true });
  const titulos = capturas.getByRole("heading", { name: `Mesa ${MESA_NUMERO} · Yape`, exact: true });
  await expect(titulos).toHaveCount(2);
  const primera = titulos.nth(0).locator("..");
  let numeroOperacion = "";

  await test.step("«Verificar con IA» abre la captura del cliente en el recortador (recorte obligatorio)", async () => {
    await primera.getByRole("button", { name: "🔍 Verificar con IA", exact: true }).click();
    await expect(primera.getByTestId("zona-recorte").getByRole("img", { name: "Captura del Yape para recortar" })).toBeVisible({ timeout: 30_000 });
    // No se pide archivo: la imagen la trajo el servidor.
    await expect(primera.getByLabel(/^Captura del Yape \(PNG/)).toHaveCount(0);
    await expect(primera.getByRole("button", { name: "Verificar captura", exact: true })).toBeDisabled();
    await recortarConDedo(caja, [0.05, 0.2], [0.95, 0.7]);
    await primera.getByRole("button", { name: "Recortar", exact: true }).click();
    await expect(primera.getByRole("button", { name: "Verificar captura", exact: true })).toBeEnabled();
  });

  await test.step("la IA (simulada) dice «Coincide» y propone el n.º; nada se confirma solo", async () => {
    await primera.getByRole("button", { name: "Verificar captura", exact: true }).click();
    const veredicto = primera.getByTestId("veredicto-yape");
    await expect(veredicto).toHaveAttribute("data-estado", "COINCIDE");
    await expect(veredicto).toContainText("pulsa «Llegó completo» solo si todo está bien");
    const campo = primera.getByLabel("N.º de operación", { exact: true });
    await expect(campo).toHaveValue(/^\d{8}$/);
    numeroOperacion = await campo.inputValue();
    expect((await cuentaPropia(pedido)).status).toBe("PENDING");
  });

  await test.step("caja confirma con su botón de siempre («Llegó completo») y se guarda el n.º", async () => {
    await primera.getByRole("button", { name: "Llegó completo", exact: true }).click();
    // Caja tiene 10 s para deshacer; luego se registra y el pago previo libera la cocina.
    await expect.poll(async () => (await cuentaPropia(pedido)).status, { timeout: 30_000 }).toBe("IN_PROGRESS");
    const propio = await cuentaPropia(pedido);
    const pagos = await pedido.admin.from("payments").select("reference").eq("table_session_id", propio.table_session_id!)
      .eq("status", "CONFIRMED").eq("method", "YAPE");
    expect(pagos.error).toBeNull();
    expect(pagos.data!.map((f) => f.reference)).toContain(numeroOperacion);
  });

  await test.step("segundo intento con el mismo n.º → mensaje de n.º ya usado", async () => {
    await expect(titulos).toHaveCount(1);
    const segunda = titulos.nth(0).locator("..");
    await segunda.getByLabel("N.º de operación", { exact: true }).fill(numeroOperacion);
    await segunda.getByRole("button", { name: "Llegó completo", exact: true }).click();
    await expect(segunda.getByText("Ese n.º de operación ya se usó en otro pago de este restaurante. Revisa la captura"))
      .toBeVisible({ timeout: 30_000 });
    // La segunda captura sigue pendiente (la limpieza la rechaza con «No llegó»).
    await expect(titulos).toHaveCount(1);
  });
});
