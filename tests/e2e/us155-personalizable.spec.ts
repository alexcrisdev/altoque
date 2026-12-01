import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { iniciarSesion } from "./ayuda";
import { cerrarSesionDemo, correosDemo } from "./sesion-demo.mjs";

// US-155 (Dashboard personalizable): IA_SIMULADA=1 y Supabase LOCAL. Al terminar (aunque falle) se
// borran las preferencias del dueño demo con su propia sesión (la RLS le deja borrar las suyas).
async function limpiarPreferencias() {
  const cliente = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await cliente.auth.signInWithPassword({ email: correosDemo.dueno, password: process.env.DEMO_PASSWORD! });
  if (data.user) await cliente.from("dashboard_preferences").delete().eq("user_id", data.user.id);
  await cliente.auth.signOut({ scope: "local" });
}
test.beforeEach(async () => { await limpiarPreferencias(); });
test.afterEach(async ({ context }) => { await limpiarPreferencias(); await cerrarSesionDemo(context); });

const panel = (page: Page) => page.getByRole("dialog", { name: "Personalizar mi Dashboard" });
const TOQUI = /Abrir el chat con Toqui/;

async function entrar(page: Page) {
  await page.goto("/login");
  await iniciarSesion(page, "dueno");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
}

async function guardar(page: Page) {
  await panel(page).getByRole("button", { name: "Guardar" }).click();
  await expect(panel(page).getByRole("status")).toHaveText("Guardado.");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
}

test("US-155: ocultar el mapa de calor y ordenar se guarda (al recargar sigue igual)", async ({ page }) => {
  await entrar(page);
  await expect(page.getByText("Mapa de calor", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Personalizar/ }).click();
  await expect(panel(page).getByRole("button", { name: "Completo" })).toHaveAttribute("aria-pressed", "true");

  // Ocultar el mapa de calor y subir el gráfico hasta arriba (↑ con teclado y táctil).
  await panel(page).getByRole("checkbox", { name: /Mapa de calor/ }).uncheck();
  const subir = panel(page).getByRole("button", { name: "Subir Gráfico de ventas" });
  for (let i = 0; i < 6; i++) await subir.click();
  await expect(panel(page).getByRole("button", { name: "Subir Gráfico de ventas" })).toBeDisabled(); // ya es la primera
  // Sin guardar, nada cambia todavía.
  await expect(page.locator(".tarjetas-dashboard").getByText("Mapa de calor", { exact: true })).toBeAttached();
  await guardar(page);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(page.getByText("Mapa de calor", { exact: true })).toHaveCount(0);
  // El gráfico va primero: antes que el resumen y que las cifras.
  const primera = page.locator(".tarjetas-dashboard > *").first();
  await expect(primera).toHaveAttribute("data-tour", "grafico");
  // Las cifras siguen juntas en una fila.
  await expect(page.getByRole("region", { name: "Indicadores del período" }).getByRole("heading", { level: 3 }))
    .toHaveText(["Ventas", "Pedidos", "Ticket promedio", "Satisfacción", "Tiempo de cocina"]);
  // «Restablecer» vuelve a «Completo» al guardar.
  await page.getByRole("button", { name: /Personalizar/ }).click();
  await panel(page).getByRole("button", { name: "Restablecer" }).click();
  await guardar(page);
  await expect(page.getByText("Mapa de calor", { exact: true })).toBeVisible();
});

test("US-155: vista rápida «Cocina» (y las tarjetas «solo Hoy» no se ven en 7 días)", async ({ page }) => {
  await entrar(page);
  await page.getByRole("button", { name: /Personalizar/ }).click();
  await panel(page).getByRole("button", { name: "Cocina", exact: true }).click();
  await expect(panel(page).getByRole("button", { name: "Cocina", exact: true })).toHaveAttribute("aria-pressed", "true");
  await guardar(page);

  const cifras = page.getByRole("region", { name: "Indicadores del período" });
  await expect(cifras.getByRole("heading", { level: 3 })).toHaveText(["Tiempo de cocina"]);
  await expect(page.getByRole("heading", { name: "Alertas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mesas en vivo" })).toBeVisible();
  await expect(page.getByText("Tiempos de cocina por etapa", { exact: true })).toBeVisible();
  await expect(page.locator('[data-tour="resumen-ia"]')).toHaveCount(0); // sin resumen: no se llama a la IA
  await expect(page.getByRole("heading", { name: "Top 5 más vendidos" })).toHaveCount(0);

  await page.getByRole("navigation", { name: "Elegir período" }).getByRole("link", { name: "7 días" }).click();
  await expect(page).toHaveURL(/periodo=7d/);
  await expect(page.getByRole("heading", { name: "Mesas en vivo" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Alertas" })).toHaveCount(0);
  await expect(cifras.getByRole("heading", { level: 3 })).toHaveText(["Tiempo de cocina"]);
  await page.getByRole("button", { name: /Personalizar/ }).click();
  await expect(panel(page).getByText(/Solo en Hoy: en este período no se ve/).first()).toBeVisible();
});

test("US-155: Toqui propone el tablero; «Aplicar» lo cambia y «Cancelar» no cambia nada", async ({ page }) => {
  await entrar(page);
  await page.getByRole("button", { name: "Ahora no" }).click({ timeout: 3000 }).catch(() => {});
  await page.getByRole("button", { name: TOQUI }).click();
  const chat = page.getByRole("dialog", { name: "Toqui" });
  const escribir = async (texto: string) => {
    await chat.getByRole("textbox", { name: /Escribe tu pregunta/ }).fill(texto);
    await chat.getByRole("button", { name: "Enviar" }).click();
  };

  // «Cancelar»: nada cambia.
  await escribir("muéstrame solo ventas");
  await expect(chat.getByText(/Te propongo: Resumen de IA, Ventas, Pedidos/)).toBeVisible();
  await chat.getByRole("button", { name: "Cancelar" }).click();
  await expect(chat.getByText("Listo, no cambié nada.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Mesas en vivo" })).toBeVisible();
  await expect(page.getByText("Mapa de calor", { exact: true })).toBeVisible();

  // «Aplicar»: el Dashboard cambia (vista Cocina).
  await page.getByRole("button", { name: TOQUI }).click();
  await escribir("arma mi dashboard para ver la cocina");
  await expect(chat.getByText("Te propongo: Tiempo de cocina, Tiempos de cocina por etapa, Alertas, Mesas en vivo. ¿Lo aplico?")).toBeVisible();
  await chat.getByRole("button", { name: "Aplicar" }).last().click();
  await expect(chat.getByText("¡Listo! Tu Dashboard ya cambió.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Indicadores del período" }).getByRole("heading", { level: 3 })).toHaveText(["Tiempo de cocina"]);
  await expect(page.getByRole("heading", { name: "Top 5 más vendidos" })).toHaveCount(0);
});

test("US-155: si Toqui no está en el Dashboard, «Aplicar» lleva al Dashboard ya armado", async ({ page }) => {
  await entrar(page);
  await page.goto("/admin/productos");
  await page.getByRole("button", { name: TOQUI }).click();
  const chat = page.getByRole("dialog", { name: "Toqui" });
  await chat.getByRole("textbox", { name: /Escribe tu pregunta/ }).fill("quita el mapa de calor");
  await chat.getByRole("button", { name: "Enviar" }).click();
  await expect(chat.getByText(/Te propongo:/)).toBeVisible();
  await chat.getByRole("button", { name: "Aplicar" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(page.getByText("Mapa de calor", { exact: true })).toHaveCount(0);
});
