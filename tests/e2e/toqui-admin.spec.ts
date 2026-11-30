import { test, expect } from "@playwright/test";
import { iniciarSesion } from "./ayuda";
import { cerrarSesionDemo } from "./sesion-demo.mjs";

// US-152: Toqui del administrador. La IA va en modo simulado (IA_SIMULADA=1): nunca llama a Claude.
test.afterEach(async ({ context }) => { await cerrarSesionDemo(context); });

const TOQUI = /Abrir el chat con Toqui/;

for (const rol of ["dueno", "admin"] as const) {
  test(`US-152: ${rol} ve a Toqui, toca un chip y recibe la respuesta simulada`, async ({ page }) => {
    await page.goto("/login");
    await iniciarSesion(page, rol);
    await expect(page).toHaveURL(/\/admin$/);

    await page.getByRole("button", { name: TOQUI }).click();
    const chat = page.getByRole("dialog", { name: "Toqui" });
    await expect(chat).toBeVisible();
    await expect(chat.getByText("¡Hola! Soy Toqui. Pregúntame cómo va tu restaurante.")).toBeVisible();

    await chat.getByRole("button", { name: "¿Cómo me fue hoy?", exact: true }).click();
    await expect(chat.getByText(/Respuesta simulada de Toqui/)).toBeVisible({ timeout: 30_000 });

    // También está en las demás pantallas del admin.
    await page.keyboard.press("Escape");
    await page.goto("/admin/productos");
    await expect(page.getByRole("button", { name: TOQUI })).toBeVisible();
  });
}

// US-152: las guías y las preguntas sugeridas se pliegan para que la conversación ocupe el panel.
for (const [nombre, viewport] of [["escritorio", { width: 1366, height: 768 }], ["360 px", { width: 360, height: 740 }]] as const) {
  test(`US-152: guías y preguntas sugeridas plegables (${nombre})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/login");
    await iniciarSesion(page, "admin");
    await page.getByRole("button", { name: TOQUI }).click();
    const chat = page.getByRole("dialog", { name: "Toqui" });
    const guias = chat.getByRole("button", { name: /^Guías/ });
    const sugeridas = chat.getByRole("button", { name: "Preguntas sugeridas" });
    const mensajes = chat.locator(".toqui-mensajes");

    // Sin preguntas: desplegadas.
    await expect(guias).toHaveAttribute("aria-expanded", "true");
    await expect(sugeridas).toHaveAttribute("aria-expanded", "true");
    await expect(chat.getByRole("button", { name: /Primeros pasos/ })).toBeVisible();
    const altoAntes = (await mensajes.boundingBox())!.height;

    // Tocar una pregunta la envía y la fila se pliega sola; las guías también (ya preguntó).
    await chat.getByRole("button", { name: "¿Cómo me fue hoy?", exact: true }).click();
    await expect(chat.getByText(/Respuesta simulada de Toqui/)).toBeVisible({ timeout: 30_000 });
    await expect(sugeridas).toHaveAttribute("aria-expanded", "false");
    await expect(guias).toHaveAttribute("aria-expanded", "false");
    await expect(chat.getByRole("button", { name: "¿Qué se agotó?" })).toBeHidden();
    await expect.poll(async () => (await mensajes.boundingBox())!.height).toBeGreaterThan(altoAntes);
    // El último mensaje se ve.
    await expect(chat.getByText(/Respuesta simulada de Toqui/).last()).toBeInViewport();

    // Se pueden abrir cuando se quiera, y se recuerda la elección.
    await sugeridas.click();
    await expect(sugeridas).toHaveAttribute("aria-expanded", "true");
    await expect(chat.getByRole("button", { name: "¿Qué se agotó?" })).toBeVisible();
    await expect(page.evaluate(() => localStorage.getItem("altoque:toqui-plegado:admin"))).resolves.toBe('{"sugerencias":true}');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });
}

test("US-163: el mesero ve su propio Toqui", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "mesero");
  await expect(page).toHaveURL(/\/mesero$/);
  await expect(page.getByRole("heading", { name: "Panel mesero", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: TOQUI })).toBeVisible();
});

// US-153: opiniones de clientes con la base vectorial (en modo simulado no se busca ni se llama a Claude).
test("US-153: el admin pregunta de qué se quejan sus clientes y recibe la respuesta simulada", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "admin");
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: TOQUI }).click();
  const chat = page.getByRole("dialog", { name: "Toqui" });
  await chat.getByRole("button", { name: "¿De qué se quejan mis clientes?", exact: true }).click();
  await expect(chat.getByText(/Respuesta simulada de Toqui/)).toBeVisible({ timeout: 30_000 });
});
