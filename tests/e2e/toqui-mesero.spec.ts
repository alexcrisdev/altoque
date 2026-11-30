import { expect } from "@playwright/test";
import { MESA_NUMERO, test } from "./ayuda";

test("US-163: Toqui consulta el estado en vivo sin cambiar la mesa", async ({ pedido }) => {
  await pedido.abrirMesa();
  const mesero = await pedido.staff("mesero");
  await mesero.goto("/mesero");
  await mesero.getByRole("button", { name: /Abrir el chat con Toqui/ }).click();
  const chat = mesero.getByRole("dialog", { name: "Toqui" });
  await chat.getByRole("button", { name: "¿Qué mesas me esperan?", exact: true }).click();
  await expect(chat.getByText("Este es el estado actual de tus mesas:", { exact: false })).toBeVisible();
  await expect(chat.getByText(/Solicitudes de pago en caja:/)).toBeVisible();
  await expect(chat.getByText(/Pedidos listos para llevar a la mesa:/)).toBeVisible();
  await expect(chat.getByText(new RegExp(`Mesas habilitadas en los últimos 15 minutos:.*Mesa ${MESA_NUMERO}`))).toBeVisible();
  await mesero.keyboard.press("Escape");
  const mesa = mesero.getByRole("listitem").filter({ has: mesero.getByRole("heading", { name: `Mesa ${MESA_NUMERO}`, exact: true }) });
  await expect(mesa.getByText(/Ocupada desde/)).toBeVisible();
});
