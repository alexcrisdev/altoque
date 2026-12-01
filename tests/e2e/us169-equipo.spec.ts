import { test, expect, type Browser, type Page } from "@playwright/test";
import { iniciarSesion } from "./ayuda";
import { cerrarSesionDemo } from "./sesion-demo.mjs";

// US-169 (Fase 1): el dueño invita a un mesero con un enlace, el mesero crea su contraseña en
// otro navegador y entra a /mesero; al desactivarlo pierde el acceso y al reactivarlo vuelve.
// Solo Supabase local: crea una cuenta nueva (correo @local.test) en la base local desechable.
test.afterEach(async ({ context }) => { await cerrarSesionDemo(context); });

async function navegadorNuevo(browser: Browser): Promise<Page> {
  const contexto = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  return contexto.newPage();
}

test("US-169: invitar a un mesero con enlace, crear contraseña, desactivar y reactivar", async ({ page, browser, baseURL }) => {
  const marca = Date.now();
  const nombre = `Mesero E2E ${marca}`;
  const correo = `mesero-e2e-${marca}@local.test`;
  const clave = `Clave-segura-${marca}`;

  await page.goto("/login");
  await iniciarSesion(page, "dueno");
  await page.getByRole("navigation", { name: "Mi restaurante" }).getByRole("link", { name: /Mi restaurante.*Equipo/ }).click();
  await expect(page).toHaveURL(/\/admin\/equipo$/);
  await expect(page.getByRole("heading", { name: "Equipo", level: 1 })).toBeVisible();
  // El menú sigue con 5 pestañas.
  await expect(page.getByRole("navigation", { name: "Navegación de admin" }).getByRole("link")).toHaveCount(5);

  // Invitar: el enlace se muestra una vez, con «Copiar» y el aviso.
  await page.getByRole("button", { name: "+ Invitar persona" }).click();
  const panel = page.getByRole("dialog", { name: "Invitar a una persona" });
  await panel.getByRole("textbox", { name: "Nombre" }).fill(nombre);
  await panel.getByRole("textbox", { name: "Correo" }).fill(correo.toUpperCase());
  await panel.getByRole("combobox", { name: "Rol" }).selectOption("WAITER");
  await panel.getByRole("button", { name: "Invitar" }).click();
  await expect(panel.getByText(`Invitación lista para ${nombre} (Mesero).`)).toBeVisible();
  await expect(panel.getByText(/Compártelo solo con esa persona\. Vence en 1 hora\./)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Copiar" })).toBeVisible();
  const enlace = await panel.getByRole("textbox", { name: "Enlace de acceso" }).inputValue();
  expect(new URL(enlace).origin).toBe(new URL(baseURL!).origin);
  expect(new URL(enlace).pathname).toBe("/auth/confirmar");
  expect(page.url()).not.toContain("token_hash"); // nunca en la URL del admin
  await panel.getByRole("button", { name: "Listo" }).click();

  const fila = page.getByRole("row", { name: new RegExp(nombre) });
  await expect(fila).toContainText(correo); // en minúsculas
  await expect(fila).toContainText("Invitado sin entrar aún");
  await expect(page.getByText(new RegExp(`invitó a ${nombre} como Mesero`))).toBeVisible();

  // En otro navegador: abre el enlace, toca «Continuar», crea su contraseña y entra a /mesero.
  const mesero = await navegadorNuevo(browser);
  await mesero.goto(enlace);
  await expect(mesero.getByRole("heading", { name: "Te invitaron a AlToque" })).toBeVisible();
  await mesero.getByRole("button", { name: "Continuar" }).click();
  await expect(mesero).toHaveURL(/\/cuenta\/crear-contrasena$/);
  // Menos de 8 caracteres: el navegador ya no deja enviarla (minLength). Distintas: lo dice el servidor.
  await expect(mesero.getByLabel("Contraseña nueva")).toHaveAttribute("minlength", "8");
  await mesero.getByLabel("Contraseña nueva").fill(clave);
  await mesero.getByLabel("Repite la contraseña").fill(`${clave}x`);
  await mesero.getByRole("button", { name: "Guardar y entrar" }).click();
  await expect(mesero.getByRole("alert").filter({ hasText: "Las dos contraseñas no coinciden." })).toBeVisible();
  await mesero.getByLabel("Contraseña nueva").fill(clave);
  await mesero.getByLabel("Repite la contraseña").fill(clave);
  await mesero.getByRole("button", { name: "Guardar y entrar" }).click();
  await expect(mesero).toHaveURL(/\/mesero$/);

  // El enlace ya se usó: en otro navegador dice que no sirve.
  const otro = await navegadorNuevo(browser);
  await otro.goto(enlace);
  await otro.getByRole("button", { name: "Continuar" }).click();
  await expect(otro.getByRole("heading", { name: "Este enlace ya no sirve" })).toBeVisible();
  expect(otro.url()).not.toContain("token_hash");
  await otro.context().close();

  await page.reload();
  await expect(fila).toContainText("Activo");

  // Desactivar (con motivo): su siguiente página va a /sin-acceso.
  await fila.getByRole("button", { name: `Desactivar: ${nombre}` }).click();
  const confirmar = page.getByRole("dialog", { name: `¿Desactivar a ${nombre}?` });
  await confirmar.getByRole("textbox", { name: "Motivo (opcional)" }).fill("Prueba E2E");
  await confirmar.getByRole("button", { name: "Desactivar" }).click();
  await expect(confirmar.getByText("Desactivado: pierde el acceso en su siguiente página.")).toBeVisible();
  await confirmar.getByRole("button", { name: "Listo" }).click();
  await expect(fila).toContainText("Desactivado");
  await expect(page.getByText(new RegExp(`desactivó a ${nombre}\\. Motivo: Prueba E2E`))).toBeVisible();

  await mesero.goto("/mesero");
  await expect(mesero).toHaveURL(/\/sin-acceso$/);

  // Reactivar: vuelve a entrar.
  await fila.getByRole("button", { name: `Reactivar: ${nombre}` }).click();
  const reactivar = page.getByRole("dialog", { name: `¿Reactivar a ${nombre}?` });
  await reactivar.getByRole("button", { name: "Reactivar" }).click();
  await expect(reactivar.getByText("Reactivado: puede volver a entrar.")).toBeVisible();
  await reactivar.getByRole("button", { name: "Listo" }).click();

  await mesero.goto("/mesero");
  await expect(mesero).toHaveURL(/\/mesero$/);
  await cerrarSesionDemo(mesero.context());
  await mesero.context().close();

  // Deja la base local ordenada: la cuenta de prueba queda desactivada.
  await fila.getByRole("button", { name: `Desactivar: ${nombre}` }).click();
  await page.getByRole("dialog", { name: `¿Desactivar a ${nombre}?` }).getByRole("button", { name: "Desactivar" }).click();
  await expect(fila).toContainText("Desactivado");
});

test("US-169: invitar un correo que ya tiene cuenta no la agrega al equipo", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "dueno"); // dueño de la Pollería
  await page.goto("/admin/equipo");
  await page.getByRole("button", { name: "+ Invitar persona" }).click();
  const panel = page.getByRole("dialog", { name: "Invitar a una persona" });
  // La cuenta demo del mesero ya existe (trabaja en otro restaurante).
  await panel.getByRole("textbox", { name: "Nombre" }).fill("Cuenta ajena");
  await panel.getByRole("textbox", { name: "Correo" }).fill("mesero@demo.altoque.pe");
  await panel.getByRole("combobox", { name: "Rol" }).selectOption("WAITER");
  await panel.getByRole("button", { name: "Invitar" }).click();
  await expect(panel.getByText("Ese correo ya tiene una cuenta en AlToque. Por ahora solo puedes invitar correos nuevos.")).toBeVisible();
  await expect(panel.getByRole("textbox", { name: "Enlace de acceso" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("row", { name: /mesero@demo\.altoque\.pe/ })).toHaveCount(0);
});

test("US-169: el admin no ve botones sobre el dueño ni sobre sí mismo", async ({ page }) => {
  await page.goto("/login");
  await iniciarSesion(page, "admin");
  await page.goto("/admin/equipo");
  const dueno = page.getByRole("row", { name: /Dueño Demo/ }).first();
  await expect(dueno).toContainText("Dueño");
  await expect(dueno.getByRole("button")).toHaveCount(0);
  const yo = page.getByRole("row", { name: /\(tú\)/ });
  await expect(yo.getByRole("button")).toHaveCount(0);
});
