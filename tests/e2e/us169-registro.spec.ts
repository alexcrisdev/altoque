import { test, expect, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { cerrarSesionDemo } from "./sesion-demo.mjs";

// US-169 (Fase 2): registro del dueño. El registro real es con Google (no se puede en el CI); aquí la
// cuenta nueva se crea en el Supabase LOCAL (como si acabara de entrar con Google) y desde ahí sigue
// el flujo de la app: «Datos de tu restaurante» → /admin con la bienvenida de Toqui.
// Crea un restaurante de prueba en la base local desechable.
test.use({ storageState: { cookies: [], origins: [] } }); // navegador limpio: la bienvenida aparece
test.afterEach(async ({ context }) => { await cerrarSesionDemo(context); });

async function entrarConCuentaNueva(contexto: BrowserContext, origen: string, nombre: string) {
  const cookies: { name: string; value: string }[] = [];
  const cliente = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { getAll: () => [], setAll: (nuevas) => { cookies.push(...nuevas); } },
  });
  const { data, error } = await cliente.auth.signUp({
    email: `duena-e2e-${Date.now()}@local.test`, password: `Clave-segura-${Date.now()}`, options: { data: { full_name: nombre } },
  });
  if (error || !data.session) throw new Error("No se pudo crear la cuenta en Supabase local");
  await contexto.addCookies(cookies.map(({ name, value }) => ({ name, value, url: origen, sameSite: "Lax" as const })));
}

test("US-169: el login ofrece crear restaurante y /registro explica que es con Google", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Crea tu restaurante" }).click();
  await expect(page).toHaveURL(/\/registro$/);
  await expect(page.getByRole("heading", { name: "Crea tu restaurante" })).toBeVisible();
  // En las pruebas Google no está configurado (sin NEXT_PUBLIC_GOOGLE_LOGIN): no hay botón que falle.
  await expect(page.getByRole("button", { name: "Continuar con Google" })).toHaveCount(0);
  await expect(page.getByText("El registro con Google aún no está activo.")).toBeVisible();
  // Sin sesión, «Datos de tu restaurante» vuelve a /registro.
  await page.goto("/registro/restaurante");
  await expect(page).toHaveURL(/\/registro$/);
  // Quien entra con Google sin invitación ve qué hacer.
  await page.goto("/sin-acceso?motivo=sin-invitacion");
  await expect(page.getByText("Pide a tu restaurante que te invite con este correo.")).toBeVisible();
});

test("US-169: una cuenta nueva crea su restaurante y entra a /admin con la bienvenida de Toqui", async ({ page, baseURL }) => {
  await entrarConCuentaNueva(page.context(), new URL(baseURL!).origin, "Dueña E2E");
  await page.goto("/registro/restaurante");
  await expect(page.getByRole("heading", { name: "Datos de tu restaurante" })).toBeVisible();
  await expect(page.getByLabel("Tu nombre")).toHaveValue("Dueña E2E"); // el nombre que trae la cuenta (Google)
  await expect(page.getByLabel("Nombre del local principal")).toHaveValue("Local principal");

  // Validación en el servidor (el navegador no la frena: noValidate).
  await page.getByLabel("Nombre del restaurante").fill("A");
  await page.getByRole("button", { name: "Crear mi restaurante" }).click();
  await expect(page.getByText("Escribe el nombre del restaurante (2 a 80 caracteres).")).toBeVisible();

  await page.getByLabel("Nombre del restaurante").fill(`Restaurante E2E ${Date.now()}`);
  await page.getByRole("button", { name: "Crear mi restaurante" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  // Toqui ofrece la bienvenida y «Primeros pasos» (US-154).
  await expect(page.getByText("¿Te muestro AlToque en 1 minuto?")).toBeVisible();
  await page.getByRole("button", { name: "Ahora no" }).click();
  await page.getByRole("button", { name: /Abrir el chat con Toqui/ }).click();
  await expect(page.getByRole("dialog", { name: "Toqui" }).getByRole("button", { name: /Primeros pasos · 0\/5/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // Es dueño: ve su equipo (solo él) y no puede crear un segundo restaurante.
  await page.getByRole("navigation", { name: "Mi restaurante" }).getByRole("link", { name: /Equipo/ }).click();
  await expect(page.getByRole("row", { name: /Dueña E2E \(tú\)/ })).toContainText("Dueño");
  await page.goto("/registro/restaurante");
  await expect(page).toHaveURL(/\/admin$/);
});
