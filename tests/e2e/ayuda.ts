import { StockPrueba } from "../soporte/stock-prueba";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { aceptarDialogoDeAccion } from "./dialogos";
import {
  cerrarSesionDemo,
  correosDemo as correos,
  iniciarSesion,
} from "./sesion-demo.mjs";

export { iniciarSesion } from "./sesion-demo.mjs";

export const RESTAURANTE = "10000000-0000-0000-0000-000000000001";
export const MESA_NUMERO = Number(process.env.E2E_MESA_NUMERO || 3);

if (
  !Number.isInteger(MESA_NUMERO) ||
  MESA_NUMERO < 1 ||
  MESA_NUMERO === 2
) {
  throw new Error(
    "E2E_MESA_NUMERO debe identificar una mesa demo positiva distinta de Mesa 2.",
  );
}

export const TOKEN_MESA =
  process.env.E2E_MESA_TOKEN || `demo-mesa-${MESA_NUMERO}`;

export const TOKEN_MOSTRADOR =
  process.env.E2E_MOSTRADOR_TOKEN || "demo-mostrador";

export type RolDemo = keyof typeof correos;

function variable(nombre: string) {
  const valor = process.env[nombre];

  if (!valor) {
    throw new Error(`Configura ${nombre} para ejecutar E2E.`);
  }

  return valor;
}

// Usuario normal con RLS para verificar y limpiar los pedidos propios.
// US-106: cada paso opera con la cuenta de su rol (mesero, caja…); admin solo consulta y limpia.
async function clienteAdminDemo(rol: RolDemo = "admin") {
  const cliente = createClient(
    variable("NEXT_PUBLIC_SUPABASE_URL"),
    variable("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );

  const { error } = await cliente.auth.signInWithPassword({
    email: correos[rol],
    password: variable("DEMO_PASSWORD"),
  });

  if (error) {
    throw new Error(
      `No se pudo autenticar ${rol} demo para el E2E.`,
    );
  }

  return cliente;
}

export async function pedidosPropios(
  cliente: SupabaseClient,
  marca: string,
) {
  const { data, error } = await cliente
    .from("orders")
    .select(
      "id, order_number, daily_number, business_date, status, modality, source, table_session_id, total, order_items!inner(observation, quantity)",
    )
    .eq("restaurant_id", RESTAURANTE)
    .eq("order_items.observation", marca);

  if (error) {
    throw new Error(
      "No se pudieron consultar los pedidos propios de E2E.",
    );
  }

  return data;
}

export async function cancelarPedido(
  page: Page,
  id: string,
  marca: string,
) {
  await page.goto(`/admin/pedidos/${id}`);

  await expect(
    page.getByText(marca, { exact: true }),
  ).toBeVisible();

  await aceptarDialogoDeAccion(
    page,
    () =>
      page
        .getByRole("button", {
          name: "Cancelar pedido",
          exact: true,
        })
        .click(),
    "prompt",
    "Escribe el motivo de cancelación:",
    `PRUEBA E2E: limpieza ${marca}`,
  );

  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Pedido cancelado." }),
  ).toBeVisible();
}

export async function abrirSesionMesa(page: Page) {
  const mesa = page.getByRole("listitem").filter({
    has: page.getByRole("heading", {
      name: `Mesa ${MESA_NUMERO}`,
      exact: true,
    }),
  });

  await expect(
    mesa.getByText("Libre", { exact: true }),
    `Mesa ${MESA_NUMERO} debe estar libre; no se tocan sesiones ajenas`,
  ).toBeVisible();

  await mesa
    .getByRole("button", {
      name: "Abrir sesión",
      exact: true,
    })
    .click();

  // Comprobar el estado durable después del refresco.
  await expect(
    mesa.getByRole("button", {
      name: "Cerrar sesión",
      exact: true,
    }),
  ).toBeVisible();
}

export async function cerrarMesa(
  page: Page,
  sesionId: string,
) {
  await page.goto("/mesero");

  const mesa = page.getByRole("listitem").filter({
    has: page.getByRole("heading", {
      name: `Mesa ${MESA_NUMERO}`,
      exact: true,
    }),
  });

  // El formulario debe apuntar a nuestra sesión.
  const formulario = mesa.locator("form").filter({
    has: page.locator(
      `input[name="sesionId"][value="${sesionId}"]`,
    ),
  });

  await expect(
    formulario.locator('input[name="sesionId"]'),
  ).toHaveValue(sesionId);

  await aceptarDialogoDeAccion(
    page,
    () =>
      formulario
        .getByRole("button", {
          name: "Cerrar sesión",
          exact: true,
        })
        .click(),
    "confirm",
    "¿Quieres cerrar la sesión de esta mesa?",
  );

  await expect(
    mesa.getByText("Libre", { exact: true }),
  ).toBeVisible();
}

export type EntornoPedido = {
  marca: string;
  admin: SupabaseClient;
  // US-106: cliente de API con la cuenta del rol que hace el paso (se cierra al terminar).
  api: (rol: RolDemo) => Promise<SupabaseClient>;
  staff: (rol: RolDemo) => Promise<Page>;
  abrirMesa: () => Promise<void>;
  alLimpiar: (tarea: () => Promise<void>) => void;
  prepararStock: () => Promise<{ id: string; name: string }>;
};

async function paginaStaff(
  browser: Browser,
  baseURL: string,
  rol: RolDemo,
) {
  const contexto = await browser.newContext({ baseURL });
  const page = await contexto.newPage();

  await page.goto("/login");
  await iniciarSesion(page, rol);

  return { contexto, page };
}

export const test = base.extend<{ pedido: EntornoPedido }>({
  pedido: async (
    { browser, baseURL },
    ejecutar,
    testInfo,
  ) => {
    const marca = `PRUEBA E2E ${randomUUID()}`;
    const admin = await clienteAdminDemo();
    const stockPrueba = new StockPrueba(RESTAURANTE);
    const contextos: BrowserContext[] = [];
    const paginas = new Map<RolDemo, Page>();
    const tareasLimpieza: (() => Promise<void>)[] = [];
    const clientesApi = new Map<RolDemo, SupabaseClient>();

    async function api(rol: RolDemo) {
      if (rol === "admin") return admin;
      if (!clientesApi.has(rol)) clientesApi.set(rol, await clienteAdminDemo(rol));
      return clientesApi.get(rol)!;
    }

    let sesionPropia: string | undefined;
    let intentoAbrir = false;
    let falloEscenario = false;

    async function staff(rol: RolDemo) {
      if (!paginas.has(rol)) {
        const nuevo = await paginaStaff(
          browser,
          baseURL!,
          rol,
        );

        contextos.push(nuevo.contexto);
        paginas.set(rol, nuevo.page);
      }

      return paginas.get(rol)!;
    }

    async function sesionMesa() {
      const { data, error } = await admin
        .from("table_sessions")
        .select(
          "id, opened_at, closed_at, dining_tables!inner(number)",
        )
        .eq("restaurant_id", RESTAURANTE)
        .eq("dining_tables.number", MESA_NUMERO)
        .is("closed_at", null);

      if (error) {
        throw new Error(
          "No se pudo verificar la sesión de la mesa E2E.",
        );
      }

      return data;
    }

    try {
      await ejecutar({
        marca,
        admin,
        api,
        staff,
        alLimpiar: (tarea) => tareasLimpieza.push(tarea),
        prepararStock: async () => {
          // El pedido de prueba necesita pasar por cocina.
          const { data, error } = await admin.from("products").select("id,name,categories!inner(active)")
            .eq("restaurant_id", RESTAURANTE).eq("active", true).eq("available", true).eq("categories.active", true)
            .eq("requires_preparation", true)
            .order("price").order("id").limit(1).single();
          if (error || !data) throw new Error("No existe un producto activo para la prueba E2E.");
          await stockPrueba.preparar(data.id, 1);
          return { id: data.id, name: data.name };
        },
        abrirMesa: async () => {
          expect(
            await sesionMesa(),
            `Mesa ${MESA_NUMERO} ocupada: se suspende sin tocar datos ajenos`,
          ).toHaveLength(0);

          const mesero = await staff("mesero");
          intentoAbrir = true;

          await abrirSesionMesa(mesero);

          const sesiones = await sesionMesa();

          expect(sesiones).toHaveLength(1);
          sesionPropia = sesiones[0].id;
        },
      });
    } catch (error) {
      falloEscenario = true;
      throw error;
    } finally {
      // Intentar toda la limpieza aunque falle alguna parte.
      const errores: string[] = [];

      for (const tarea of tareasLimpieza.reverse()) {
        try {
          await tarea();
        } catch {
          errores.push(
            "No se pudo completar la recuperación de la cuenta propia de US-030.",
          );
        }
      }

      async function conservadoPorCierre(
        p: Awaited<ReturnType<typeof pedidosPropios>>[number],
      ) {
        const consulta = admin
          .from("account_closures")
          .select("id")
          .eq("restaurant_id", RESTAURANTE);

        const { data, error } = await (
          p.table_session_id
            ? consulta.eq(
                "table_session_id",
                p.table_session_id,
              )
            : consulta.eq("order_id", p.id)
        ).maybeSingle();

        if (error) {
          throw new Error(
            "No se pudo verificar el cierre del pedido propio.",
          );
        }

        // Un pedido cerrado y entregado se conserva como historial.
        return Boolean(data) && p.status === "DELIVERED";
      }

      try {
        const pedidos = await pedidosPropios(admin, marca);

        for (const p of pedidos) {
          if (
            p.status === "CANCELLED" ||
            (await conservadoPorCierre(p))
          ) {
            continue;
          }

          try {
            await cancelarPedido(
              await staff("admin"),
              p.id,
              marca,
            );
          } catch {
            errores.push(
              `No se canceló el pedido propio N.º ${p.order_number}.`,
            );
          }
        }

        const restantes = await pedidosPropios(admin, marca);

        for (const p of restantes) {
          if (
            p.status !== "CANCELLED" &&
            !(await conservadoPorCierre(p))
          ) {
            errores.push(
              `Quedó sin finalizar el pedido propio N.º ${p.order_number}.`,
            );
          }
        }
      } catch {
        errores.push(
          "No se pudo comprobar la limpieza de pedidos propios.",
        );
      }

      if (intentoAbrir) {
        try {
          const sesiones = await sesionMesa();
          const pedidos = await pedidosPropios(admin, marca);

          // Una fecha reciente no demuestra propiedad.
          const propia = sesiones.find(
            (s) =>
              s.id === sesionPropia ||
              (!sesionPropia &&
                pedidos.some(
                  (p) => p.table_session_id === s.id,
                )),
          );

          if (propia) {
            const { data: ajenos, error } = await admin
              .from("orders")
              .select("id")
              .eq("restaurant_id", RESTAURANTE)
              .eq("table_session_id", propia.id);

            if (error) {
              throw new Error(
                "No se pudieron verificar los pedidos de la sesión.",
              );
            }

            const idsPropios = new Set(
              pedidos.map((p) => p.id),
            );

            if (
              (ajenos ?? []).some(
                (p) => !idsPropios.has(p.id),
              )
            ) {
              throw new Error(
                "La sesión contiene pedidos ajenos; no se cierra automáticamente.",
              );
            }

            await cerrarMesa(
              await staff("mesero"),
              propia.id,
            );

            expect(await sesionMesa()).toHaveLength(0);
          } else if (sesiones.length) {
            errores.push(
              `Mesa ${MESA_NUMERO} tiene una sesión cuya propiedad no está demostrada; no se modificó.`,
            );
          }
        } catch {
          errores.push(
            `No se pudo cerrar la sesión propia de Mesa ${MESA_NUMERO}; revisar antes de repetir.`,
          );
        }
      }

      await stockPrueba.restaurar().catch(error => errores.push(String(error)));

      const evidencias: string[] = [];

      async function adjuntar(
        nombre: string,
        opciones: Parameters<typeof testInfo.attach>[1],
      ) {
        try {
          await testInfo.attach(nombre, opciones);
        } catch {
          evidencias.push(
            `No se pudo adjuntar ${nombre}.`,
          );
        }
      }

      if (errores.length) {
        await adjuntar("limpieza-pendiente", {
          body: `${marca}\n${errores.join("\n")}`,
          contentType: "text/plain",
        });
      }

      if (
        falloEscenario ||
        testInfo.status !== testInfo.expectedStatus ||
        errores.length
      ) {
        await adjuntar("sesion-prueba", {
          body: JSON.stringify({
            marca,
            mesa: MESA_NUMERO,
            sesionId: sesionPropia ?? null,
            intentoAbrir,
          }),
          contentType: "application/json",
        });
      }

      for (const [rol, page] of paginas) {
        const fallo =
          falloEscenario ||
          testInfo.status !== testInfo.expectedStatus ||
          errores.length > 0;

        const captura = testInfo.outputPath(`${rol}.png`);

        if (fallo) {
          if (page.isClosed()) {
            evidencias.push(
              `Sin captura de ${rol}: la página ya estaba cerrada.`,
            );
            continue;
          }

          try {
            await page.screenshot({
              path: captura,
              fullPage: true,
            });

            await adjuntar(`${rol}-captura`, {
              path: captura,
              contentType: "image/png",
            });
          } catch {
            evidencias.push(
              `No se pudo capturar ${rol}; la página o el navegador pudo cerrarse durante la captura.`,
            );
          }
        }
      }

      // US-106 (Fase C): cerrar la sesión de cada cuenta de prueba antes de cerrar su
      // navegador, también si la prueba falló.
      const salidas = await Promise.allSettled(
        contextos.map((c) => cerrarSesionDemo(c)),
      );

      if (salidas.some((s) => s.status === "rejected")) {
        errores.push("No se pudieron cerrar todas las sesiones de prueba.");
      }

      const cierres = await Promise.allSettled(
        contextos.map((c) => c.close()),
      );

      if (
        cierres.some(
          (c) => c.status === "rejected",
        )
      ) {
        errores.push(
          "No se pudieron cerrar todos los contextos E2E.",
        );
      }

      try {
        // Solo la sesión local de cada cliente: "global" cerraría también los navegadores.
        for (const cliente of clientesApi.values()) await cliente.auth.signOut({ scope: "local" });
        const { error } = await admin.auth.signOut({
          scope: "local",
        });

        if (error) {
          errores.push(
            "No se pudo cerrar la autenticación de limpieza E2E.",
          );
        }
      } catch {
        errores.push(
          "Falló el cierre de autenticación de limpieza E2E.",
        );
      }

      if (evidencias.length) {
        console.warn(evidencias.join("\n"));

        await adjuntar("evidencia-no-disponible", {
          body: evidencias.join("\n"),
          contentType: "text/plain",
        });
      }

      if (errores.length) {
        // Conservar el fallo principal y adjuntar los errores de limpieza.
        await adjuntar("resultado-limpieza", {
          body: `${marca}\n${errores.join("\n")}`,
          contentType: "text/plain",
        });

        if (
          !falloEscenario &&
          testInfo.status === testInfo.expectedStatus &&
          testInfo.errors.length === 0
        ) {
          expect(
            errores,
            "La limpieza forma parte de la aceptación E2E",
          ).toEqual([]);
        }
      }
    }
  },
});

export async function prepararCarrito(
  page: Page,
  token: string,
  pedido: EntornoPedido,
) {
  const marca = pedido.marca;
  const producto = await pedido.prepararStock();
  await page.setViewportSize({
    width: 390,
    height: 844,
  });

  await page.goto(`/m/${token}`);

  await expect(
    page.getByRole("heading", {
      name:
        token === TOKEN_MESA
          ? `Mesa ${MESA_NUMERO}`
          : "Pedido para llevar",
      exact: true,
    }),
    "El QR demo debe estar activo y corresponder a la ubicación esperada",
  ).toBeVisible();

  const tarjeta = page.getByRole("button", { name: /S\// }).filter({ has: page.getByText(producto.name, { exact: true }) });
  await expect(tarjeta, "Debe identificarse únicamente el producto cuyo stock preparamos").toHaveCount(1);
  await expect(tarjeta).not.toContainText("Agotado");
  await tarjeta.click();

  const detalle = page.getByRole("dialog");

  await detalle
    .getByRole("button", {
      name: "Agregar al carrito",
      exact: true,
    })
    .click();

  await detalle
    .getByRole("button", {
      name: "Cerrar detalle",
      exact: true,
    })
    .click();

  await page
    .getByRole("button", {
      name: /^Ver carrito:/,
    })
    .click();

  const carrito = page.getByRole("dialog", {
    name: "Tu carrito",
  });

  await carrito
    .getByLabel(/^Observaciones para/)
    .fill(marca);

  const nombre = carrito.getByLabel(/^Nombre/);

  if (await nombre.count()) {
    await nombre.fill("PRUEBA E2E");

    await carrito
      .getByLabel(/^Teléfono/)
      .fill("999999999");
  }

  await expect(carrito.getByRole("button", { name: "Confirmar pedido", exact: true })).toBeDisabled();
  await carrito.getByRole("button", { name: "No", exact: true }).click();
  await expect(
    carrito.getByRole("button", {
      name: "Confirmar pedido",
      exact: true,
    }),
  ).toBeEnabled();

  return carrito;
}

export async function confirmarYVerificar(
  page: Page,
  pedido: EntornoPedido,
  doble = false,
) {
  const boton = page.getByRole("button", {
    name: "Confirmar pedido",
    exact: true,
  });

  if (doble) {
    // Dos eventos en el mismo turno ejercitan el bloqueo inmediato.
    await boton.evaluate(
      (elemento: HTMLButtonElement) => {
        elemento.click();
        elemento.click();
      },
    );
  } else {
    await boton.click();
  }

  const mensaje = page
    .getByText(/^Tu número de pedido es \d+$/)
    .first();

  await expect(mensaje).toBeVisible();

  const numero = Number(
    (await mensaje.innerText()).match(/\d+/)![0],
  );

  await expect
    .poll(
      async () =>
        (
          await pedidosPropios(
            pedido.admin,
            pedido.marca,
          )
        ).length,
    )
    .toBe(1);

  const registros = await pedidosPropios(
    pedido.admin,
    pedido.marca,
  );

  expect(
    // US-105: el cliente ve el número del día.
    Number(registros[0].daily_number),
  ).toBe(numero);

  // Pago previo obligatorio: todo pedido QR (mesa o para llevar) espera pago.
  const esperaPago = registros[0].source === "QR";

  const estadoInicial = esperaPago
    ? "PENDING"
    : "IN_PROGRESS";

  expect(registros[0].status).toBe(estadoInicial);

  const inicial = await pedido.admin
    .from("order_status_history")
    .select("to_status")
    .eq("restaurant_id", RESTAURANTE)
    .eq("order_id", registros[0].id)
    .is("from_status", null)
    .single();

  expect(inicial.error).toBeNull();

  expect(
    inicial.data?.to_status,
  ).toBe(estadoInicial);

  expect(registros[0].order_items).toHaveLength(1);

  expect(
    registros[0].order_items[0].quantity,
  ).toBe(1);

  if (esperaPago) {
    // US-085: cerrar el diálogo antes de pulsar el enlace exterior.
    const carrito = page.getByRole("dialog", {
      name: "Tu carrito",
    });

    await carrito
      .getByRole("button", {
        name: "Cerrar",
        exact: true,
      })
      .click({ timeout: 10_000 });

    await expect(carrito).not.toBeVisible();

    await page
      .getByRole("link", {
        name: "Ver el estado de mi pedido",
        exact: true,
      })
      .click({ timeout: 10_000 });

    await expect(
      page.getByText("Esperando pago", {
        exact: true,
      }),
    ).toBeVisible();

    const cocina = await pedido.staff("cocina");

    await cocina.goto("/cocina");

    await expect(
      cocina.getByRole("heading", {
        level: 1,
      }),
    ).toBeVisible();

    await expect(
      cocina.getByText(`Pedido N.º ${numero}`, {
        exact: true,
      }),
    ).toHaveCount(0);

    await expect(
      cocina.getByRole("button", {
        name: `Marcar listo el pedido N.º ${numero}`,
        exact: true,
      }),
    ).toHaveCount(0);
  } else {
    await verificarEnCocina(pedido, numero);
  }

  const mesero = await pedido.staff("mesero");

  await mesero.goto("/mesero");

  await expect(
    mesero
      .getByRole("link", {
        name: `Ver pedido N.º ${numero}`,
        exact: true,
      })
      .first(),
  ).toBeVisible();

  // Detectar un segundo registro tardío después del recorrido.
  expect(
    await pedidosPropios(
      pedido.admin,
      pedido.marca,
    ),
  ).toHaveLength(1);
}

export async function verificarEnCocina(
  pedido: EntornoPedido,
  numero: number,
) {
  const cocina = await pedido.staff("cocina");

  await cocina.goto("/cocina");

  await expect(
    cocina.getByText(`Pedido N.º ${numero}`, {
      exact: true,
    }),
  ).toBeVisible();

  await expect(
    cocina.getByText(
      `Observación: ${pedido.marca}`,
      { exact: true },
    ),
  ).toBeVisible();

  await expect(
    cocina.getByRole("button", {
      name: `Marcar listo el pedido N.º ${numero}`,
      exact: true,
    }),
  ).toBeVisible();
}
