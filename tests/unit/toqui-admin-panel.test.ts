import { describe, expect, it } from "vitest";
import {
  armarFotoPanel, esPreguntaDelPanel, MAX_CARACTERES_FOTO_PANEL, type DatosPanel,
} from "../../src/features/ia/toqui-admin/panel-logica";
import type { ProductoAdmin } from "../../src/features/carta/admin-productos";
import type { Miembro } from "../../src/features/equipo/logica";
import type { PedidoCocina } from "../../src/features/cocina/tipos";
import type { CuentaAbierta } from "../../src/features/pago-cierre/cuentas";

// US-170: Toqui del administrador consulta su panel (solo lectura y sin datos personales).

const AHORA = Date.parse("2026-12-01T20:00:00Z"); // 15:00 en Lima

function producto(id: string, nombre: string, extra: Partial<ProductoAdmin> = {}): ProductoAdmin {
  return {
    id, category_id: "c-fondos", name: nombre, description: null, price: 32, image_url: "https://x/foto.webp",
    available: true, active: true, ingredients: null, allergens: [], alcohol_percent: null, volume_ml: null,
    requires_preparation: true, ...extra,
  };
}

const miembro = (rol: Miembro["roles"][number], extra: Partial<Miembro> = {}): Miembro => ({
  userId: `u-${rol}-${Math.random()}`, nombre: "Rosa Quispe", correo: "rosa.quispe@correo.pe", roles: [rol],
  activo: true, pendiente: false, ultimoAcceso: null, estado: "activo", ...extra,
});

const cuenta = (titulo: string, saldo: number, porVerificar = 0): CuentaAbierta => ({
  href: "/admin/cuentas/x", titulo, detalle: "1 pedido", consumoCentimos: saldo, pagadoCentimos: 0,
  saldoCentimos: saldo, porVerificar, esperaPagoDesde: null,
});

const pedido = (numero: number, mesa: number | null, estado: "IN_PROGRESS" | "READY", minutosAtras: number): PedidoCocina => ({
  id: `p${numero}`, numero, creadoEn: new Date(AHORA - minutosAtras * 60_000).toISOString(), estado,
  modalidad: mesa === null ? "TAKEAWAY" : "DINE_IN", asistido: false, mesaNumero: mesa, nombreCliente: "Juan Pérez",
  items: [{ nombre: "Lomo saltado", cantidad: 2, observacion: null }], incidenciasAbiertas: [],
  alergia: mesa === 4 ? ({ alergenos: ["mariscos"] } as unknown as PedidoCocina["alergia"]) : null,
});

function datos(extra: Partial<DatosPanel> = {}): DatosPanel {
  return {
    ahora: AHORA,
    categorias: [{ id: "c-fondos", name: "Fondos", active: true }, { id: "c-bebidas", name: "Bebidas", active: true }],
    productos: [
      producto("p1", "Lomo saltado"),
      producto("p2", "Arroz con mariscos", { allergens: ["mariscos"], price: 35 }),
      producto("p3", "Inca Kola 500 ml", { category_id: "c-bebidas", price: 6, image_url: null, requires_preparation: false }),
      producto("p4", "Plato antiguo", { active: false }),
    ],
    stockHoy: [{ id: "p2", name: "Arroz con mariscos", cantidad: 2, vendidos: 2 }],
    mesas: [
      { id: "m1", numero: 1, activa: true, local: "Centro", tieneQrActivo: true, qrActivo: null },
      { id: "m4", numero: 4, activa: true, local: "Centro", tieneQrActivo: true, qrActivo: null },
      { id: "m9", numero: 9, activa: true, local: "Centro", tieneQrActivo: false, qrActivo: null },
    ],
    cuentas: [cuenta("Mesa 4", 6400, 1), cuenta("Para llevar N.º 3 – Juan Pérez", 1800)],
    pedidos: [pedido(12, 4, "IN_PROGRESS", 18), pedido(13, null, "READY", 5)],
    esperandoPago: 1,
    equipo: [miembro("OWNER"), miembro("WAITER"), miembro("WAITER", { pendiente: true }), miembro("KITCHEN", { activo: false })],
    ...extra,
  };
}

describe("esPreguntaDelPanel: qué preguntas usan la foto del panel", () => {
  it.each([
    "qué productos tengo creado",
    "¿Qué platos tienen mariscos?",
    "¿Cuánto cuesta el lomo saltado?",
    "¿Qué mesas están abiertas ahora?",
    "¿Qué mesas no tienen QR?",
    "¿Cuántos meseros tengo?",
    "¿Hay Yape por verificar?",
    "¿Qué cuentas tienen saldo pendiente?",
    "¿Cuántos pedidos hay en cocina?",
    "¿Cuánto me queda de arroz con mariscos?",
  ])("«%s» → panel", (pregunta) => {
    expect(esPreguntaDelPanel(pregunta)).toBe(true);
  });

  it.each([
    "¿Cómo me fue hoy?",
    "¿Qué plato se vendió más esta semana?",
    "¿Cuál es mi hora pico?",
    "¿Cuánto debo preparar mañana?",
    "¿Qué se agotó?",
    "¿Cuántos pedidos tuve ayer?",
  ])("«%s» → sigue con métricas", (pregunta) => {
    expect(esPreguntaDelPanel(pregunta)).toBe(false);
  });
});

describe("armarFotoPanel", () => {
  it("resume carta, stock, mesas, cuentas, pedidos y equipo", () => {
    const foto = armarFotoPanel(datos());
    expect(foto.horaLima).toContain("01/12/2026");
    expect(foto.carta).toMatchObject({ totalProductos: 3, productosInactivos: 1 });
    expect(foto.carta?.categorias).toEqual([
      { nombre: "Fondos", productos: 2, activa: true }, { nombre: "Bebidas", productos: 1, activa: true },
    ]);
    expect(foto.carta?.productos).toEqual([
      { nombre: "Lomo saltado", categoria: "Fondos", precio: 32 },
      { nombre: "Arroz con mariscos", categoria: "Fondos", precio: 35, agotado: true, quedanHoy: 0, alergenos: ["mariscos"] },
      { nombre: "Inca Kola 500 ml", categoria: "Bebidas", precio: 6, sinFoto: true, noPasaPorCocina: true },
    ]);
    expect(foto.mesas).toEqual({
      total: 3, activas: 3, sinQrActivo: [9],
      abiertas: [{ mesa: "Mesa 4", consumo: 64, pagado: 0, saldo: 64, pagosPorVerificar: 1 }],
    });
    expect(foto.cuentasParaLlevarAbiertas).toEqual([{ saldo: 18, pagosPorVerificar: 0 }]);
    expect(foto.pedidosEnCurso).toEqual({
      enPreparacion: 1, listosParaEntregar: 1, esperandoPago: 1,
      detalle: [
        { numero: 12, donde: "Mesa 4", estado: "en preparación", minutos: 18, platos: 2, conAlergia: true },
        { numero: 13, donde: "Para llevar", estado: "listo para entregar", minutos: 5, platos: 2, conAlergia: false },
      ],
    });
    expect(foto.equipo).toEqual([
      { rol: "Dueño", activos: 1, invitadosSinEntrar: 0, desactivados: 0 },
      { rol: "Mesero", activos: 1, invitadosSinEntrar: 1, desactivados: 0 },
      { rol: "Cocina", activos: 0, invitadosSinEntrar: 0, desactivados: 1 },
    ]);
  });

  it("no lleva nombres de clientes ni nombres o correos del personal", () => {
    const texto = JSON.stringify(armarFotoPanel(datos()));
    for (const dato of ["Juan", "Pérez", "Rosa", "Quispe", "@", "correo"]) expect(texto).not.toContain(dato);
  });

  it("una sección que no se pudo leer queda null (Toqui lo dice, no inventa)", () => {
    const foto = armarFotoPanel(datos({ productos: null, equipo: null, pedidos: null }));
    expect(foto.carta).toBeNull();
    expect(foto.equipo).toBeNull();
    expect(foto.pedidosEnCurso).toBeNull();
    expect(foto.mesas?.total).toBe(3);
  });

  it("una carta muy grande no pasa el tope: omite productos y dice cuántos", () => {
    const muchos = Array.from({ length: 300 }, (_, i) =>
      producto(`x${i}`, `Plato de prueba con nombre bastante largo número ${i}`, { allergens: ["gluten", "lácteos"] }));
    const foto = armarFotoPanel(datos({ productos: muchos }));
    expect(JSON.stringify(foto).length).toBeLessThanOrEqual(MAX_CARACTERES_FOTO_PANEL);
    expect(foto.carta?.totalProductos).toBe(300);
    expect(foto.carta?.productosOmitidos).toBe(300 - (foto.carta?.productos.length ?? 0));
    expect(foto.carta?.productos.length).toBeGreaterThan(0);
  });
});
