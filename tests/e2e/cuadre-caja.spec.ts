import { test, expect } from "@playwright/test";
import { iniciarSesion } from "./ayuda";
import { cerrarSesionDemo } from "./sesion-demo.mjs";

// US-167: «Cuadre del día» en /caja con IA_SIMULADA=1 (nunca llama a Claude). Solo Supabase local.
// Solo lectura: no crea pedidos ni pagos; usa el efectivo esperado que haya en la base local.

test.afterEach(async ({ context }) => { await cerrarSesionDemo(context); });

const aSoles = (texto: string) => Number(texto.replace(/[^\d.]/g, ""));

test("US-167: la caja ve el cuadre a 360 px, calcula la diferencia con color y Toqui explica sin inventar cifras", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/login");
  await iniciarSesion(page, "caja");
  await page.goto("/caja");

  const cuadre = page.getByRole("region", { name: "Cuadre del día", exact: true });
  await expect(cuadre).toBeVisible();
  await expect(cuadre.getByText(/solo pagos confirmados hoy \(hora de Lima\)/)).toBeVisible();
  const delDia = aSoles(await cuadre.getByText("Efectivo del día", { exact: true }).locator("..").locator("dd").innerText());
  const FONDO = 100; // la caja abrió con S/ 100 de sencillo
  const esperado = delDia + FONDO;

  await test.step("sin efectivo contado: totales y Toqui, pero sin diferencia", async () => {
    await expect(cuadre.getByTestId("diferencia-cuadre")).toHaveCount(0);
    await cuadre.getByRole("button", { name: "Explicar con Toqui", exact: true }).click();
    const explicacion = cuadre.getByTestId("explicacion-toqui");
    await expect(explicacion).toContainText("Respuesta simulada de Toqui");
    await expect(explicacion).toHaveAttribute("data-verificada", "true");
  });

  const contado = cuadre.getByLabel("Efectivo contado en caja (S/)");
  await cuadre.getByLabel("Fondo inicial (sencillo) (S/)").fill(FONDO.toFixed(2));
  const calcular = cuadre.getByRole("button", { name: "Calcular diferencia", exact: true });

  await test.step("fondo + efectivo del día → Cuadra (verde)", async () => {
    await contado.fill(esperado.toFixed(2));
    await calcular.click();
    await expect(cuadre.getByTestId("diferencia-cuadre")).toHaveAttribute("data-estado", "CUADRA");
    await expect(cuadre.getByTestId("esperado-cajon")).toContainText(`S/ ${esperado.toFixed(2)}`);
  });

  await test.step("S/ 1.00 más → Sobra dinero (naranja) con el monto", async () => {
    await contado.fill((esperado + 1).toFixed(2));
    await calcular.click();
    await expect(cuadre.getByTestId("diferencia-cuadre")).toHaveAttribute("data-estado", "SOBRA");
    await expect(cuadre.getByTestId("diferencia-cuadre")).toContainText("Sobra dinero: S/ 1.00");
  });

  {
    await test.step("S/ 1.00 menos → Falta dinero (rojo)", async () => {
      await contado.fill((esperado - 1).toFixed(2));
      await calcular.click();
      await expect(cuadre.getByTestId("diferencia-cuadre")).toHaveAttribute("data-estado", "FALTA");
    });
  }

  await test.step("el servidor rechaza un monto inválido", async () => {
    await contado.fill("-5");
    await calcular.click();
    await expect(cuadre.getByRole("alert")).toContainText("un número de 0 o más");
  });
});

test("US-167: el admin ve el mismo cuadre en Cuentas y pagos (solo lectura) y Toqui explica", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "admin");
  await page.goto("/admin/cuentas");
  const cuadre = page.getByRole("region", { name: "Cuadre del día", exact: true });
  await expect(cuadre).toBeVisible();
  await expect(cuadre.getByText("Efectivo del día", { exact: true })).toBeVisible();
  await cuadre.getByRole("button", { name: "Explicar con Toqui", exact: true }).click();
  await expect(cuadre.getByTestId("explicacion-toqui")).toHaveAttribute("data-verificada", "true");
});
