import { expect, type Page } from "@playwright/test";
import { cerrarMesa, iniciarSesion, MESA_NUMERO, RESTAURANTE, test } from "./ayuda";
import { cerrarSesionDemo } from "./sesion-demo.mjs";

// US-169: «Cerrar sesión» vive en la navegación de cada panel, así se puede salir desde
// cualquier pantalla (no solo desde la principal). Solo Supabase local.
test.afterEach(async ({ context }) => { await cerrarSesionDemo(context); });

// El botón de la barra está en el formulario «Tu cuenta» (el de cada mesa del mesero es otro).
const botonDeLaBarra = (page: Page) =>
  page.getByRole("form", { name: "Tu cuenta" }).getByRole("button", { name: "Cerrar sesión", exact: true });

async function salirDesdeLaBarra(page: Page) {
  // Una sola vez por pantalla: ya no hay otro en el encabezado de la página.
  await expect(botonDeLaBarra(page)).toHaveCount(1);
  await botonDeLaBarra(page).click();
  await expect(page).toHaveURL(/\/login$/);
}

test("US-169: el admin cierra sesión desde Productos y en el Dashboard no hay dos botones", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "admin");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("button", { name: "Cerrar sesión", exact: true })).toHaveCount(1);

  await page.goto("/admin/productos");
  await expect(page.getByRole("heading", { name: "Productos", level: 1 })).toBeVisible();
  await salirDesdeLaBarra(page);
  // Sin sesión, el panel vuelve a pedir el inicio de sesión.
  await page.goto("/admin/productos");
  await expect(page).toHaveURL(/\/login/);
});

test("US-169: el mesero cierra sesión desde Pedido asistido", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "mesero");
  await page.goto("/mesero/pedido");
  await expect(page.getByRole("link", { name: "Pedido asistido" })).toHaveAttribute("aria-current", "page");
  await salirDesdeLaBarra(page);
});

test("US-169: caja cierra sesión desde el detalle de una cuenta", async ({ pedido }) => {
  expect(MESA_NUMERO, "Solo usa la mesa reservada para E2E").toBe(5);
  await pedido.abrirMesa();
  const { data, error } = await pedido.admin.from("table_sessions")
    .select("id, dining_tables!inner(number)").eq("restaurant_id", RESTAURANTE)
    .eq("dining_tables.number", MESA_NUMERO).is("closed_at", null);
  expect(error).toBeNull();
  expect(data).toHaveLength(1);
  const sesionId = data![0].id;

  const caja = await pedido.staff("caja");
  await caja.goto(`/caja/mesa/${sesionId}`);
  await expect(caja.getByRole("heading", { name: `Cuenta · Mesa ${MESA_NUMERO}`, level: 1 })).toBeVisible();
  await salirDesdeLaBarra(caja);

  // El mesero libera la mesa con el botón de la TARJETA (su sesión sigue abierta: es otra cuenta).
  await cerrarMesa(await pedido.staff("mesero"), sesionId);
});

test("US-169: cocina cierra sesión desde la barra y en modo TV no aparece", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "cocina");
  await page.goto("/cocina?modo=tv");
  await expect(page.getByRole("heading", { name: "Cocina", level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cerrar sesión", exact: true })).toHaveCount(0);

  await page.goto("/cocina");
  await salirDesdeLaBarra(page);
});
