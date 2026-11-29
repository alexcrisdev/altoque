import { expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { deflateSync } from "node:zlib";
import { test, TOKEN_MESA, prepararCarrito, confirmarYVerificar } from "./ayuda";
import { cuentaPropia, prepararRecuperacion, rutaAdmin, saldoVisible, textoSoles } from "./pago-ayuda";

// US-166: verificador de captura de Yape con IA_SIMULADA=1 (nunca llama a Claude). Solo Supabase local.
// El modo simulado «lee» una captura perfecta: el saldo de la cuenta, hoy, el titular del Yape del
// negocio y un n.º de operación que sale de la imagen. Por eso la MISMA captura, verificada otra vez
// después de registrarla, da «Posible duplicado».

test.setTimeout(180_000);
test.use({ actionTimeout: 20_000 });

// ── Captura FALSA: PNG con píxeles al azar (distinta en cada corrida) ──────────────────
const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(datos: Buffer) {
  let c = 0xffffffff;
  for (const b of datos) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bloque(tipo: string, datos: Buffer) {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, "ascii"), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}
function capturaFalsa(ancho = 240, alto = 480) {
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  const filas = Buffer.alloc((ancho * 3 + 1) * alto);
  const ruido = randomBytes(ancho * 3 * alto);
  for (let y = 0; y < alto; y++) ruido.copy(filas, y * (ancho * 3 + 1) + 1, y * ancho * 3, (y + 1) * ancho * 3);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque("IHDR", cabecera), bloque("IDAT", deflateSync(filas)), bloque("IEND", Buffer.alloc(0)),
  ]);
}

/** Arrastra con el DEDO (pointer events de tipo touch) de una fracción a otra de la zona de recorte. */
async function recortarConDedo(page: Page, desde: [number, number], hasta: [number, number]) {
  const zona = page.getByTestId("zona-recorte");
  await expect(zona.getByRole("img")).toBeVisible();
  const caja = (await zona.boundingBox())!;
  const en = ([fx, fy]: [number, number]) => ({ clientX: caja.x + caja.width * fx, clientY: caja.y + caja.height * fy });
  const base = { pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true };
  await zona.dispatchEvent("pointerdown", { ...base, ...en(desde), buttons: 1 });
  await zona.dispatchEvent("pointermove", { ...base, ...en([(desde[0] + hasta[0]) / 2, (desde[1] + hasta[1]) / 2]), buttons: 1 });
  await zona.dispatchEvent("pointermove", { ...base, ...en(hasta), buttons: 1 });
  await zona.dispatchEvent("pointerup", { ...base, ...en(hasta), buttons: 0 });
}

test("US-166: la caja recorta con el dedo a 360 px, la IA simulada dice «Coincide» y luego «Posible duplicado»", async ({ page, pedido }) => {
  prepararRecuperacion(pedido);
  await pedido.abrirMesa();
  await prepararCarrito(page, TOKEN_MESA, pedido);
  await confirmarYVerificar(page, pedido);
  const p = await cuentaPropia(pedido);

  const caja = await pedido.staff("caja");
  await caja.setViewportSize({ width: 360, height: 800 });
  await caja.goto(p.ruta);
  const total = await saldoVisible(caja);
  await caja.getByText("Yape", { exact: true }).click();

  const captura = { name: "captura-falsa.png", mimeType: "image/png", buffer: capturaFalsa() };
  const verificar = caja.getByRole("button", { name: "Verificar captura", exact: true });
  const recortar = caja.getByRole("button", { name: "Recortar", exact: true });
  const DESDE: [number, number] = [0.1, 0.3];
  const HASTA: [number, number] = [0.9, 0.6];
  const monto = caja.getByLabel(/^Monto \(S\/\)/);
  const operacion = caja.getByLabel("N.º de operación de Yape", { exact: true });

  await test.step("el recorte es obligatorio", async () => {
    await expect(verificar).toBeDisabled();
    await caja.getByLabel(/^Captura del Yape/).setInputFiles(captura);
    await expect(recortar).toBeDisabled(); // sin zona marcada no se puede recortar
    await expect(verificar).toBeDisabled();
    await recortarConDedo(caja, DESDE, HASTA);
    await expect(recortar).toBeEnabled();
    await recortar.click();
    await expect(caja.getByRole("img", { name: "Recorte de la captura del Yape" })).toBeVisible();
    await expect(verificar).toBeEnabled();
  });

  await test.step("Coincide: la IA solo rellena los campos; la caja registra", async () => {
    await verificar.click();
    await expect(caja.getByTestId("veredicto-yape")).toHaveAttribute("data-estado", "COINCIDE");
    await expect(caja.getByTestId("veredicto-yape")).toContainText("Coincide");
    await expect(monto).toHaveValue(textoSoles(total));
    await expect(operacion).toHaveValue(/^\d{8}$/);
    await expect(caja.getByText(/^Datos propuestos por la IA/)).toBeVisible();
    // La IA no registró nada: el saldo sigue igual hasta que la caja pulsa su botón.
    expect(await saldoVisible(caja)).toBe(total);
    await caja.getByRole("button", { name: "Registrar Yape", exact: true }).click();
    await expect(caja.getByRole("status").filter({ hasText: /Yape por verificar|Por verificar/ }).first()).toBeVisible();
    expect(await saldoVisible(caja)).toBe(total); // queda «Por verificar», como siempre
  });

  await test.step("Posible duplicado: la misma captura otra vez → n.º ya usado en otro pago", async () => {
    // Mismo archivo y mismo recorte → mismo n.º simulado, que ya quedó en un pago Yape del restaurante.
    await caja.reload();
    await caja.getByText("Yape", { exact: true }).click();
    await caja.getByLabel(/^Captura del Yape/).setInputFiles(captura);
    await recortarConDedo(caja, DESDE, HASTA);
    await recortar.click();
    await verificar.click();
    await expect(caja.getByTestId("veredicto-yape")).toHaveAttribute("data-estado", "POSIBLE_DUPLICADO");
    await expect(caja.getByTestId("veredicto-yape"))
      .toContainText("Posible duplicado: n.º de operación ya usado en otro pago del restaurante");
  });

  await test.step("Cuentas del admin: la misma captura coincide con el Yape registrado (no es duplicado de sí mismo)", async () => {
    const admin = await pedido.staff("admin");
    await admin.goto(rutaAdmin(p.ruta));
    await admin.getByLabel(/^Captura del Yape/).setInputFiles(captura);
    await recortarConDedo(admin, DESDE, HASTA);
    await admin.getByRole("button", { name: "Recortar", exact: true }).click();
    await admin.getByRole("button", { name: "Verificar captura", exact: true }).click();
    await expect(admin.getByTestId("veredicto-yape")).toHaveAttribute("data-estado", "COINCIDE");
    await expect(admin.getByTestId("veredicto-yape")).toContainText("pulsa «Confirmar recepción» solo si todo está bien");
    // La IA no confirmó nada: el Yape sigue «Por verificar» con sus botones.
    await expect(admin.getByRole("button", { name: "Confirmar recepción", exact: true })).toBeVisible();
  });

  await test.step("limpieza: el admin rechaza el Yape de prueba", async () => {
    const admin = await pedido.staff("admin");
    await admin.goto(rutaAdmin(p.ruta));
    await admin.getByRole("button", { name: "Rechazar", exact: true }).click();
    await expect(admin.getByRole("button", { name: "Rechazar", exact: true })).toHaveCount(0);
  });
});
