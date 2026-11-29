import { expect, test as testBase, type Page } from "@playwright/test";
import { test, MESA_NUMERO, RESTAURANTE, pedidosPropios, iniciarSesion } from "./ayuda";

if (process.env.E2E_CHROME_LOCAL) {
  test.use({ launchOptions: { executablePath: process.env.E2E_CHROME_LOCAL } });
  testBase.use({ launchOptions: { executablePath: process.env.E2E_CHROME_LOCAL } });
}

test("US-162: dicta, revisa y confirma con IA simulada", async ({ pedido }) => {
  const producto = await pedido.prepararStock();
  await pedido.abrirMesa();
  const antes = await pedido.admin.from("orders").select("id").eq("restaurant_id", RESTAURANTE);
  expect(antes.error).toBeNull();
  const mesero = await pedido.staff("mesero");
  await mesero.addInitScript((nombre) => {
    class VozSimulada {
      lang = "";
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        if (this.lang !== "es-PE") throw new Error("Idioma inesperado");
        this.onresult?.({ results: [[{ transcript: `1 ${nombre}` }]] });
        this.onend?.();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: VozSimulada, configurable: true });
  }, producto.name);
  const paginaPedido = await mesero.goto("/mesero/pedido");
  expect(paginaPedido?.headers()["permissions-policy"]).toBe("camera=(), microphone=(self), geolocation=()");
  const otraPagina = await mesero.request.get("/mesero");
  expect(otraPagina.headers()["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
  await expect(mesero.getByRole("heading", { name: "Pedido asistido", exact: true })).toBeVisible();
  await mesero.getByRole("combobox").first().selectOption({ label: `Mesa ${MESA_NUMERO}` }, { timeout: 20_000 });
  await mesero.getByRole("button", { name: "🎤 Dictar" }).click();
  await expect(mesero.getByLabel("Texto del pedido")).toHaveValue(`1 ${producto.name}`);
  await mesero.getByRole("button", { name: "Interpretar pedido" }).click();
  await expect(mesero.getByLabel(`Observación para ${producto.name}`)).toBeVisible();
  await expect(mesero.getByLabel("Texto del pedido")).toHaveValue("");
  const antesDeConfirmar = await pedido.admin.from("orders").select("id").eq("restaurant_id", RESTAURANTE);
  expect(antesDeConfirmar.error).toBeNull();
  expect(antesDeConfirmar.data?.map((p) => p.id).sort()).toEqual(antes.data?.map((p) => p.id).sort());
  await mesero.getByLabel(`Observación para ${producto.name}`).fill(pedido.marca);
  await mesero.getByRole("button", { name: "No", exact: true }).click();
  await mesero.getByRole("button", { name: "Registrar pedido", exact: true }).click();
  await expect(mesero.getByText("Pedido registrado", { exact: true })).toBeVisible();
  await expect.poll(async () => (await pedidosPropios(pedido.admin, pedido.marca)).length).toBe(1);
});

async function abrirMesero(mesero: Page) {
  if (process.env.E2E_COOKIES_MESERO_LOCAL) {
    await mesero.context().addCookies(JSON.parse(process.env.E2E_COOKIES_MESERO_LOCAL));
  } else {
    await mesero.goto("/login");
    await iniciarSesion(mesero, "mesero");
  }
  await mesero.goto("/mesero/pedido");
}

testBase("US-162: el JSON simulado agrega el ID y la cantidad correctos al carrito", async ({ page: mesero }) => {
  await abrirMesero(mesero);
  const nombre = await mesero.locator('section[aria-labelledby="titulo-carta"] li').filter({ has: mesero.getByRole("button", { name: "Agregar", exact: true, disabled: false }) }).first().locator("p").first().innerText();
  await mesero.getByLabel("Texto del pedido").fill(`2 ${nombre}`);
  await mesero.getByRole("button", { name: "Interpretar pedido" }).click();
  const linea = mesero.getByLabel(`Observación para ${nombre}`).locator("xpath=ancestor::li");
  await expect(linea).toBeVisible();
  await expect(linea.locator('[aria-live="polite"]')).toHaveText("2");
  await expect(mesero.getByLabel("Texto del pedido")).toHaveValue("");
});

testBase("US-162: dos ceviches mixtos llegan al carrito con cantidad dos", async ({ page: mesero }) => {
  await abrirMesero(mesero);
  const tarjeta = mesero.locator('section[aria-labelledby="titulo-carta"] li').filter({ has: mesero.getByText("Ceviche mixto", { exact: true }) });
  await expect(tarjeta.getByRole("button", { name: "Agregar", exact: true })).toBeEnabled();
  await mesero.getByLabel("Texto del pedido").fill("2 ceviches mixtos");
  await mesero.getByRole("button", { name: "Interpretar pedido" }).click();
  const linea = mesero.getByLabel("Observación para Ceviche mixto").locator("xpath=ancestor::li");
  await expect(linea).toBeVisible();
  await expect(linea.locator('[aria-live="polite"]')).toHaveText("2");
  await expect(mesero.getByLabel("Texto del pedido")).toHaveValue("");
});

testBase("US-162: sin productos reconocidos conserva el texto para corregirlo", async ({ page: mesero }) => {
  await abrirMesero(mesero);
  const texto = "2 productoimaginarioxyz";
  await mesero.getByLabel("Texto del pedido").fill(texto);
  await mesero.getByRole("button", { name: "Interpretar pedido" }).click();
  await expect(mesero.getByRole("status").filter({ hasText: "No se reconocieron productos disponibles" })).toBeVisible();
  await expect(mesero.getByLabel("Texto del pedido")).toHaveValue(texto);
});

for (const ancho of [360, 1280]) test(`US-162: sin voz, revisar fragmentos a ${ancho}px`, async ({ pedido }) => {
  const producto = await pedido.prepararStock();
  const mesero = await pedido.staff("mesero");
  await mesero.setViewportSize({ width: ancho, height: 900 });
  await mesero.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined, configurable: true });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined, configurable: true });
  });
  await mesero.goto("/mesero/pedido");
  await mesero.getByRole("button", { name: "🎤 Dictar" }).click();
  await expect(mesero.getByRole("status").filter({ hasText: "Este navegador no permite voz" })).toBeVisible();
  const texto = `1 ${producto.name} y productoimaginarioxyz con bebidaimaginariaxyz`;
  await mesero.getByLabel("Texto del pedido").fill(texto);
  await mesero.getByRole("button", { name: "Interpretar pedido" }).click();
  await expect(mesero.getByRole("status").filter({ hasText: "Hay partes sin reconocer" })).toBeVisible();
  await expect(mesero.getByLabel("Texto del pedido")).toHaveValue("");
  await expect(mesero.getByLabel(`Observación para ${producto.name}`)).toBeVisible();
  const revision = mesero.getByLabel("Fragmentos para revisar");
  await expect(revision.getByText("productoimaginarioxyz", { exact: true })).toBeVisible();
  await expect(revision.getByText("bebidaimaginariaxyz", { exact: true })).toBeVisible();
  await revision.getByRole("button", { name: "Corregir 1" }).click();
  await expect(mesero.getByLabel("Texto del pedido")).toBeFocused();
  await mesero.keyboard.type("ceviche");
  await expect(mesero.getByLabel("Texto del pedido")).not.toHaveValue(texto);
  const textoCorregido = await mesero.getByLabel("Texto del pedido").inputValue();
  expect(textoCorregido).toContain("ceviche");
  await mesero.route("**/mesero/pedido", async (ruta) => {
    if (ruta.request().method() === "POST") await ruta.abort();
    else await ruta.continue();
  });
  await mesero.getByRole("button", { name: "Interpretar pedido" }).click();
  await expect(mesero.getByRole("status").filter({ hasText: "No se pudo interpretar" })).toBeVisible();
  await expect(mesero.getByLabel("Texto del pedido")).toHaveValue(textoCorregido);
});
