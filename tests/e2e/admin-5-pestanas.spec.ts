import { expect, type Page } from "@playwright/test";
import { confirmarYVerificar, iniciarSesion, pedidosPropios, prepararCarrito, test, TOKEN_MOSTRADOR } from "./ayuda";
import { cerrarSesionDemo } from "./sesion-demo.mjs";

// US-157: panel admin en 5 pestañas. Solo Supabase local. Cada prueba deja los datos como estaban
// (el stock y la configuración del mostrador se restauran; el pedido lo cancela la limpieza de `pedido`).
test.afterEach(async ({ context }) => { await cerrarSesionDemo(context); });

async function entrar(page: Page, rol: "admin" | "dueno" = "admin") {
  await page.goto("/login");
  await iniciarSesion(page, rol);
  await expect(page).toHaveURL(/\/admin$/);
}

test("US-157: el menú del admin muestra solo las 5 pestañas", async ({ page }) => {
  await entrar(page);
  const menu = page.getByRole("navigation", { name: "Navegación de admin" });
  await expect(menu.getByRole("link")).toHaveText(["Dashboard", "Mesas y QR", "Productos", "Pedidos", "Cuentas y pagos"]);
  await expect(menu.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  // US-155: Reportes se unió al Dashboard (ya no hay enlace «Ver reportes»).
  await expect(page.getByRole("link", { name: "Ver reportes" })).toHaveCount(0);
});

test("US-157 y US-155: /admin/stock, /admin/para-llevar y /admin/reportes redirigen a su pestaña nueva", async ({ page }) => {
  await entrar(page);
  await page.goto("/admin/stock");
  await expect(page).toHaveURL(/\/admin\/productos$/);
  await expect(page.getByRole("heading", { name: "Productos", level: 1 })).toBeVisible();

  await page.goto("/admin/para-llevar");
  await expect(page).toHaveURL(/\/admin\/mesas\?vista=mostrador&abrir=opciones$/);
  // Se abre la ficha del mostrador en «Más opciones».
  await expect(page.getByRole("checkbox", { name: "Teléfono obligatorio" })).toBeVisible();

  // US-155: Reportes → Dashboard, con las fechas que traía.
  await page.goto("/admin/reportes?desde=2026-11-01&hasta=2026-11-07");
  await expect(page).toHaveURL(/\/admin\?desde=2026-11-01&hasta=2026-11-07$/);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
});

test("US-157: desde Productos se guarda el stock del día", async ({ page }) => {
  await entrar(page);
  await page.getByRole("navigation", { name: "Navegación de admin" }).getByRole("link", { name: "Productos" }).click();
  const campo = page.locator('[data-tour="stock-producto"] input[type="number"]').first();
  await expect(campo).toBeVisible();
  const original = await campo.inputValue();
  const minimo = Number(await campo.getAttribute("min"));
  // Espera la respuesta del servidor a CADA guardado (el mensaje del anterior puede seguir en pantalla).
  const guardar = async () => {
    const respuesta = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/admin/productos"));
    await page.getByRole("button", { name: "Guardar stock" }).click();
    await respuesta;
    await expect(page.getByRole("status").filter({ hasText: "Stock del día guardado." })).toBeVisible();
  };

  await campo.fill(String(Math.max(minimo, 1) + 40));
  await guardar();

  // Deja el stock como estaba (vacío = sin límite).
  await page.locator('[data-tour="stock-producto"] input[type="number"]').first().fill(original);
  await guardar();
  // Recargando se lee lo que quedó en la base (no lo que está escrito en la pantalla).
  await page.reload();
  await expect(page.locator('[data-tour="stock-producto"] input[type="number"]').first()).toHaveValue(original);
});

test("US-157: desde Mesas y QR se guarda la configuración del mostrador", async ({ page }) => {
  await entrar(page);
  await page.goto("/admin/mesas");
  await page.getByRole("link", { name: "Mostrador" }).click();
  await page.locator('[data-tour="estacion-mostrador"]').click();
  const ficha = page.getByRole("dialog", { name: "Mostrador" });
  const opciones = ficha.locator('[data-tour="mas-opciones-mostrador"]');
  if (!(await ficha.getByRole("checkbox", { name: "Teléfono obligatorio" }).isVisible())) await opciones.click();

  const telefono = ficha.getByRole("checkbox", { name: "Teléfono obligatorio" });
  const antes = await telefono.isChecked();
  await telefono.setChecked(!antes);
  await ficha.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(ficha.getByText("Configuración guardada.")).toBeVisible();

  // Restaura la configuración. Espera la respuesta del servidor: el mensaje del primer guardado
  // sigue en pantalla y, sin esperar, la prueba terminaba antes de restaurar (quedaba activado).
  await ficha.getByRole("checkbox", { name: "Teléfono obligatorio" }).setChecked(antes);
  const respuesta = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/admin/mesas"));
  await ficha.getByRole("button", { name: "Guardar", exact: true }).click();
  await respuesta;
  await page.goto("/admin/mesas?vista=mostrador&abrir=opciones");
  await expect(page.getByRole("checkbox", { name: "Teléfono obligatorio" })).toBeChecked({ checked: antes });
});

test("US-157: en Pedidos se filtra por estado y mesa y se abre el detalle en un panel", async ({ page, pedido }) => {
  // Un pedido para llevar de hoy (la limpieza de `pedido` lo cancela al terminar).
  await prepararCarrito(page, TOKEN_MOSTRADOR, pedido);
  await confirmarYVerificar(page, pedido);
  const [registro] = await pedidosPropios(pedido.admin, pedido.marca);

  const admin = await pedido.staff("admin");
  await admin.goto("/admin/pedidos");
  await expect(admin.getByRole("heading", { name: "Pedidos", level: 1 })).toBeVisible();
  await expect(admin.getByRole("combobox", { name: "Período" })).toHaveValue("hoy");

  // Chips de estado: «En curso» lo incluye; «Entregados» no.
  await admin.getByRole("button", { name: /^Entregados/ }).click();
  await expect(admin.locator(`a[href="/admin/pedidos/${registro.id}"]`)).toHaveCount(0);
  await admin.getByRole("button", { name: /^En curso/ }).click();
  const enlace = admin.locator(`a[href="/admin/pedidos/${registro.id}"]`);
  await expect(enlace).toBeVisible();

  // Buscar por mesa: «para llevar» lo deja; un número de mesa lo oculta.
  const buscar = admin.getByRole("searchbox", { name: "Buscar por mesa" });
  await buscar.fill("para llevar");
  await expect(enlace).toBeVisible();
  await buscar.fill("98");
  await expect(enlace).toHaveCount(0);
  await buscar.fill("");

  // Al tocar el pedido se abre su detalle en un panel lateral (la URL es la del pedido).
  await enlace.click();
  const panel = admin.getByRole("dialog", { name: new RegExp(`Pedido N\\.º ${registro.daily_number}( |$)`) });
  await expect(panel).toBeVisible();
  await expect(admin).toHaveURL(new RegExp(`/admin/pedidos/${registro.id}$`));
  await expect(panel.getByText(pedido.marca, { exact: true })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Historial de estados" })).toBeVisible();
  await expect(panel.getByRole("definition").filter({ hasText: "—" })).toBeVisible(); // sin boleta

  // Escape lo cierra y vuelve a la lista.
  await admin.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(admin).toHaveURL(/\/admin\/pedidos$/);

  // /admin/pedidos/[id] sigue funcionando como página completa.
  await admin.goto(`/admin/pedidos/${registro.id}`);
  await expect(admin.getByRole("heading", { name: new RegExp(`Pedido N\\.º ${registro.daily_number}( |$)`), level: 1 })).toBeVisible();
  await expect(admin.getByRole("button", { name: "Cancelar pedido", exact: true })).toBeVisible();
});
