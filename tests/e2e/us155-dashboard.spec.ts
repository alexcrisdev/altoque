import { test, expect, type Page } from "@playwright/test";
import { iniciarSesion } from "./ayuda";
import { cerrarSesionDemo } from "./sesion-demo.mjs";

// US-155: Dashboard único (IA_SIMULADA=1, Supabase local). Solo mira: no cambia datos.
test.afterEach(async ({ context }) => { await cerrarSesionDemo(context); });

const INDICADORES = ["Ventas", "Pedidos", "Ticket promedio", "Satisfacción", "Tiempo de cocina"];
const periodo = (page: Page) => page.getByRole("navigation", { name: "Elegir período" });
const resumen = (page: Page) => page.locator('[data-tour="resumen-ia"]');

async function revisarIndicadores(page: Page) {
  const seccion = page.getByRole("region", { name: "Indicadores del período" });
  await expect(seccion.getByRole("heading", { level: 3 })).toHaveText(INDICADORES);
  // Cada indicador dice cuánto cambió (▲▼ %) o «Sin comparación» / «Igual que…».
  for (const tarjeta of await seccion.locator(".indicador-vivo").all()) {
    await expect(tarjeta).toContainText(/[▲▼] \d+ % vs\.|Sin comparación|Igual que/);
  }
  return (await seccion.locator('[data-ayuda="ventas"] p').first().textContent())?.trim() ?? "";
}

// La base calcula los números y la IA los explica: con ventas aparece el resumen (simulado en
// las pruebas); sin ventas confirmadas no se llama a la IA y lo dice.
async function revisarResumen(page: Page, ventas: string) {
  await expect(resumen(page)).toContainText("Resumen de IA");
  await expect(resumen(page).getByRole("button", { name: "Pregúntale a Toqui" })).toBeVisible();
  await expect(resumen(page).getByRole("button", { name: "Actualizar resumen" })).toBeVisible();
  const sinVentas = /^(—|S\/\s*0\.00)$/.test(ventas); // formatearPrecio usa un espacio que no se corta
  await expect(resumen(page)).toContainText(sinVentas ? "Aún no hay ventas confirmadas en este período" : "Resumen simulado");
}

test("US-155: el dueño cambia de período y ve indicadores, gráfico, resumen y CSV", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "dueno");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

  // Hoy (en vivo): ventas por hora, alertas y mesas en vivo.
  await expect(periodo(page).getByRole("link", { name: /Hoy/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText(/^Hoy hasta las \d{2}:\d{2}, comparado con ayer/)).toBeVisible();
  const ventasHoy = await revisarIndicadores(page);
  await expect(page.getByRole("heading", { name: "Ventas por hora (hoy)" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Alertas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mesas en vivo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Top 5 más vendidos" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Los 5 menos vendidos" })).toBeVisible();
  await revisarResumen(page, ventasHoy);
  // Sin pestañas internas ni tarjeta de predicción.
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByText("Platos para preparar mañana")).toHaveCount(0);

  // «Pregúntale a Toqui» abre el chat de Toqui.
  await resumen(page).getByRole("button", { name: "Pregúntale a Toqui" }).click();
  const chat = page.getByRole("dialog", { name: "Toqui" });
  await expect(chat).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chat).toBeHidden();

  // 7 días: por día, en la URL, sin alertas de hoy.
  await periodo(page).getByRole("link", { name: "7 días" }).click();
  await expect(page).toHaveURL(/\/admin\?periodo=7d$/);
  await expect(periodo(page).getByRole("link", { name: "7 días" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Ventas por día" })).toBeVisible();
  await expect(page.getByText(/^Del \d+ \w+ al \d+ \w+ · comparado con del/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Métodos de pago" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mesas en vivo" })).toHaveCount(0);
  const ventas7 = await revisarIndicadores(page);
  await revisarResumen(page, ventas7);

  // CSV del período elegido (solo el dueño): se descarga o avisa que no hubo ventas.
  const csv = page.getByRole("link", { name: "Descargar CSV" });
  const href = await csv.getAttribute("href");
  expect(href).toMatch(/^\/api\/admin\/reportes\/ventas\?desde=\d{4}-\d{2}-\d{2}&hasta=\d{4}-\d{2}-\d{2}$/);
  const respuesta = await page.request.get(href!);
  if (respuesta.status() === 200) {
    expect(respuesta.headers()["content-type"]).toContain("text/csv");
    expect(respuesta.headers()["content-disposition"]).toMatch(/attachment; filename="altoque-ventas-/);
  } else {
    expect(respuesta.status()).toBe(404);
    expect(await respuesta.text()).toContain("No hay ventas confirmadas");
  }

  // Elegir fechas (hora de Lima).
  await periodo(page).getByRole("button", { name: "Elegir fechas" }).click();
  await page.getByLabel("Desde").fill("2026-11-01");
  await page.getByLabel("Hasta").fill("2026-11-10");
  await page.getByRole("button", { name: "Ver", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\?desde=2026-11-01&hasta=2026-11-10$/);
  await expect(page.getByText("Del 1 nov al 10 nov · comparado con del 22 oct al 31 oct")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ventas por día" })).toBeVisible();

  // Más de 90 días: avisa y no consulta.
  await page.goto("/admin?desde=2026-01-01&hasta=2026-11-10");
  await expect(page.getByText("Revisa las fechas")).toBeVisible();
  await expect(page.getByText("Elige como máximo 90 días.")).toBeVisible();
});

test("US-155: /admin/reportes redirige al Dashboard y el admin no ve «Descargar CSV»", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "admin");
  await page.goto("/admin/reportes");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Descargar CSV" })).toHaveCount(0);
  // Secciones plegadas al final.
  for (const titulo of ["Mapa de calor", "Tiempos de cocina por etapa", "Actividad y tiempos de hoy", "¿Cómo se calculan?"]) {
    await expect(page.getByText(titulo, { exact: true })).toBeVisible();
  }
});

// US-155: respuesta inmediata al cambiar de período. La respuesta del servidor se retrasa a propósito
// (1,5 s) para ver el estado de carga sin depender de lo rápida que sea la máquina.
test("US-155: al tocar «30 días» se marca al instante, dice «Cargando…» y luego llegan los datos", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "dueno");
  await expect(page.getByRole("heading", { name: "Ventas por hora (hoy)" })).toBeVisible();
  const contenido = page.locator(".contenido-periodo");
  await expect(contenido).toHaveAttribute("aria-busy", "false");
  const tamanoAntes = await page.getByRole("region", { name: "Indicadores del período" }).boundingBox();

  await page.route(/\/admin\?periodo=30d/, async (ruta) => {
    await new Promise((listo) => setTimeout(listo, 1500));
    await ruta.continue();
  });
  const treinta = periodo(page).getByRole("link", { name: "30 días" });
  await treinta.click();

  // Al instante: el botón marcado, «Cargando…» y el contenido atenuado (aria-busy), sin cambiar de tamaño.
  await expect(treinta).toHaveAttribute("aria-current", "page", { timeout: 500 });
  await expect(page.getByRole("status").filter({ hasText: "Cargando…" })).toBeVisible({ timeout: 500 });
  await expect(contenido).toHaveAttribute("aria-busy", "true");
  await expect(contenido).toHaveAttribute("data-cargando", "true");
  const tamanoCargando = await page.getByRole("region", { name: "Indicadores del período" }).boundingBox();
  expect(tamanoCargando?.height).toBe(tamanoAntes?.height);

  // Luego, los datos de 30 días.
  await expect(page).toHaveURL(/\/admin\?periodo=30d$/);
  await expect(page.getByRole("heading", { name: "Ventas por día" })).toBeVisible();
  await expect(page.getByText("Cargando…")).toHaveCount(0);
  await expect(contenido).toHaveAttribute("aria-busy", "false");
  await expect(page.getByText(/^Del \d+ \w+ al \d+ \w+ · comparado con/)).toBeVisible();
});
