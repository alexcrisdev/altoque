import { test, expect, type Page } from "@playwright/test";
import { iniciarSesion } from "./ayuda";
import { cerrarSesionDemo } from "./sesion-demo.mjs";

// US-154: tutoriales de Toqui en el admin. IA en modo simulado (IA_SIMULADA=1): «¿Cómo creo una mesa?»
// se elige por palabras clave, sin llamar a Claude. Solo corre contra Supabase local (crea una mesa ahí).
test.use({ storageState: { cookies: [], origins: [] } }); // navegador limpio: la bienvenida sí aparece
test.afterEach(async ({ context }) => { await cerrarSesionDemo(context); });

const TOQUI = /Abrir el chat con Toqui/;
const globo = (page: Page) => page.locator(".tour-unidad");

async function entrarComoDueno(page: Page) {
  await page.goto("/login");
  await iniciarSesion(page, "dueno");
  await expect(page).toHaveURL(/\/admin$/);
}

test("US-154: el dueño pregunta cómo crear una mesa, Toqui lo guía y Primeros pasos marca el avance", async ({ page }) => {
  await entrarComoDueno(page);

  // Bienvenida la primera vez.
  await expect(page.getByText("¿Te muestro AlToque en 1 minuto?")).toBeVisible();
  await page.getByRole("button", { name: "Ahora no" }).click();
  await expect(page.getByText("¿Te muestro AlToque en 1 minuto?")).toHaveCount(0);

  await page.getByRole("button", { name: TOQUI }).click();
  const chat = page.getByRole("dialog", { name: "Toqui" });
  await chat.getByRole("textbox", { name: /Escribe tu pregunta/ }).fill("¿Cómo creo una mesa?");
  await chat.getByRole("button", { name: "Enviar" }).click();
  await expect(chat.getByText(/Tengo un tutorial para eso: «Crear una mesa»/)).toBeVisible();

  // «Solo explícame»: los pasos escritos en código.
  await chat.getByRole("button", { name: "Solo explícame" }).click();
  await expect(chat.getByText("Toca «Agregar mesa» para abrir el formulario.")).toBeVisible();

  // «Guíame»: lleva a Mesas y QR y resalta cada elemento.
  await chat.getByRole("button", { name: "Guíame" }).first().click();
  await expect(page).toHaveURL(/\/admin\/mesas$/);
  await expect(globo(page)).toContainText("Paso 1 de 4");
  await expect(globo(page)).toBeFocused();
  await page.locator('[data-tour="agregar-mesa"]').click();

  await expect(globo(page)).toContainText("Paso 2 de 4");
  const numero = String(900 + Math.floor(Math.random() * 99));
  await page.locator('[data-tour="mesa-local-numero"] input[name="numero"]').fill(numero);

  await expect(globo(page)).toContainText("Paso 3 de 4");
  await globo(page).getByRole("button", { name: "Siguiente" }).click();

  await expect(globo(page)).toContainText("Paso 4 de 4");
  await page.locator('[data-tour="mesa-crear"]').click();
  await expect(globo(page)).toContainText("¡Listo! Tu mesa aparece en el plano");
  await globo(page).getByRole("button", { name: "Cerrar" }).click();
  await expect(globo(page)).toHaveCount(0);

  // La lista «Primeros pasos» marca el avance.
  await page.getByRole("button", { name: TOQUI }).click();
  // US-152: ya preguntó algo, así que las guías están plegadas: se despliegan.
  const guias = chat.getByRole("button", { name: /^Guías/ });
  await expect(guias).toHaveAttribute("aria-expanded", "false");
  await guias.click();
  await chat.getByRole("button", { name: /Primeros pasos · 1\/5/ }).click();
  await expect(chat.getByRole("progressbar", { name: "Avance de primeros pasos" })).toHaveAttribute("aria-valuenow", "20");
  await expect(chat.getByRole("listitem").filter({ hasText: "Crear mesas" })).toContainText("(hecho)");
  await expect(chat.getByRole("listitem").filter({ hasText: "Generar QR" })).toContainText("(pendiente)");
});

// US-157: los tutoriales que se movieron (stock → Productos, para llevar → Mesas y QR) funcionan
// en las pantallas nuevas. Guardan los mismos valores que ya había: no cambian datos.
test("US-157: tutoriales de stock del día y del mostrador en las pantallas nuevas", async ({ page }) => {
  await entrarComoDueno(page);
  await page.getByRole("button", { name: "Ahora no" }).click();
  const chat = page.getByRole("dialog", { name: "Toqui" });
  const cantidades = page.locator('[data-tour="stock-producto"] input[type="number"]');

  // Stock antes del tutorial (se restaura al final).
  await page.goto("/admin/productos");
  await expect(cantidades.first()).toBeVisible();
  const originales = await cantidades.evaluateAll((campos) => campos.map((c) => (c as HTMLInputElement).value));

  await page.getByRole("button", { name: TOQUI }).click();
  await chat.getByRole("textbox", { name: /Escribe tu pregunta/ }).fill("¿Cómo registro el stock de hoy?");
  await chat.getByRole("button", { name: "Enviar" }).click();
  await chat.getByRole("button", { name: "Guíame" }).last().click();
  await expect(page).toHaveURL(/\/admin\/productos$/);
  // El paso «Rellenar» es opcional: sin predicción se salta solo.
  await expect(globo(page)).toContainText(/Paso [12] de 3/);
  if (await page.locator('[data-tour="rellenar-stock"]').isVisible()) await page.locator('[data-tour="rellenar-stock"]').click();
  await expect(globo(page)).toContainText("Ajusta las unidades", { timeout: 15_000 });
  await globo(page).getByRole("button", { name: "Siguiente" }).click();
  await expect(globo(page)).toContainText("Paso 3 de 3");
  await page.getByRole("button", { name: "Guardar stock" }).click();
  await expect(globo(page)).toContainText("¡Listo! Cuando un plato llegue a 0");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status").filter({ hasText: "Stock del día guardado." })).toBeVisible();

  // Restaura el stock que había.
  for (const [i, valor] of originales.entries()) await cantidades.nth(i).fill(valor);
  const respuesta = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/admin/productos"));
  await page.getByRole("button", { name: "Guardar stock" }).click();
  await respuesta; // que termine de guardar antes de seguir (si no, la restauración se pierde)
  await page.reload();
  await expect(cantidades.first()).toHaveValue(originales[0]);

  await page.getByRole("button", { name: TOQUI }).click();
  await chat.getByRole("textbox", { name: /Escribe tu pregunta/ }).fill("¿Cómo configuro el mostrador?");
  await chat.getByRole("button", { name: "Enviar" }).click();
  await chat.getByRole("button", { name: "Guíame" }).last().click();
  await expect(page).toHaveURL(/\/admin\/mesas$/);
  await page.locator('[data-tour="zona-mostrador"]').click();
  await expect(globo(page)).toContainText("Paso 2 de 5");
  await page.locator('[data-tour="estacion-mostrador"]').click();
  // «Más opciones» puede estar abierto (mostrador sin QR): entonces el paso 3 avanza solo.
  const datos = page.locator('[data-tour="datos-para-llevar"]');
  if (!(await datos.isVisible())) await page.locator('[data-tour="mas-opciones-mostrador"]').click();
  await expect(globo(page)).toContainText("Paso 4 de 5");
  await globo(page).getByRole("button", { name: "Siguiente" }).click();
  await page.locator('[data-tour="guardar-para-llevar"]').click();
  await expect(globo(page)).toContainText("¡Listo! Tu mostrador ya pide los datos que elegiste");
});

test("US-154: lista de tutoriales, salir con Escape y lupa «¿Qué es esto?» en celular", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await entrarComoDueno(page);
  await page.getByRole("button", { name: "Ahora no" }).click();

  await page.getByRole("button", { name: TOQUI }).click();
  const chat = page.getByRole("dialog", { name: "Toqui" });
  await chat.getByRole("button", { name: "¿Qué tutoriales tienes?" }).click();
  await expect(chat.getByText("Mesas y QR", { exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "Empezar: Crear una mesa" }).click();

  await expect(globo(page)).toContainText("Paso 1 de 4");
  // A 360 px el globo no tapa el elemento resaltado (cuando termina de desplazarse) y no hay scroll horizontal.
  await expect.poll(async () => {
    const caja = await globo(page).boundingBox();
    const resaltado = await page.locator('[data-tour="agregar-mesa"]').boundingBox();
    if (!caja || !resaltado) return "sin medir";
    const seCruzan = caja.x < resaltado.x + resaltado.width && resaltado.x < caja.x + caja.width
      && caja.y < resaltado.y + resaltado.height && resaltado.y < caja.y + caja.height;
    return seCruzan ? "se cruzan" : "separados";
  }, { timeout: 5000 }).toBe("separados");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.keyboard.press("Escape");
  await expect(globo(page)).toHaveCount(0);

  // Lupa: toca algo marcado y Toqui explica qué es.
  await page.getByRole("button", { name: TOQUI }).click();
  await chat.getByRole("button", { name: /Modo ¿Qué es esto\?/ }).click();
  await expect(page.getByText("Toca algo con borde punteado y te digo qué es.")).toBeVisible();
  await page.locator('[data-ayuda="agregar-mesa"]').click();
  await expect(globo(page)).toContainText("Crea una mesa con su número, forma y sillas.");
  await expect(page.locator('[data-tour="mesa-local-numero"]')).toBeHidden(); // el toque no abrió el formulario
  await page.keyboard.press("Escape");
  await expect(page.getByText("Toca algo con borde punteado y te digo qué es.")).toHaveCount(0);
});
