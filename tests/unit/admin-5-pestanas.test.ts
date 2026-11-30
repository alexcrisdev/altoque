import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REDIRECCIONES_ADMIN } from "../../src/lib/redirecciones-admin";
import { filtrarProductos } from "../../src/features/carta/tabla-productos-logica";
import { resumenMesasEnVivo } from "../../src/features/plano-mesas/mesas-en-vivo";
import {
  armarFilas, contarPorGrupo, enlaceSeguro, filtrarPedidos, grupoDeEstado, leerPeriodo, rangoPeriodo, textoPago, vistaBoleta,
  type BoletaPedido, type PagoPedido, type PedidoBase,
} from "../../src/features/pedidos/pedidos-lista-logica";
import { TUTORIALES_ADMIN } from "../../src/features/ia/tutoriales-admin/tutoriales";

// US-157: panel admin simplificado a 5 pestañas (lógica pura).

const pedido = (p: Partial<PedidoBase> & Pick<PedidoBase, "id">): PedidoBase => ({
  numero: 1, fecha: "2026-11-28", creadoEn: "2026-11-28T17:00:00.000Z", modalidad: "DINE_IN", estado: "PENDING",
  mesaNumero: 4, nombre: null, telefono: null, totalCentimos: 3600, unidades: 2, sesionId: null, ...p,
});

describe("menú del admin", () => {
  const menu = readFileSync("src/components/navegacion-panel.tsx", "utf8");
  const admin = /admin: \[(.*)\],/.exec(menu)?.[1] ?? "";

  it("tiene solo las 5 pestañas en orden", () => {
    expect([...admin.matchAll(/\["(\/admin[^"]*)", "([^"]+)"\]/g)].map((m) => [m[1], m[2]])).toEqual([
      ["/admin", "Dashboard"], ["/admin/mesas", "Mesas y QR"], ["/admin/productos", "Productos"],
      ["/admin/pedidos", "Pedidos"], ["/admin/cuentas", "Cuentas y pagos"],
    ]);
  });

  it("US-155: Reportes se unió al Dashboard (ya no hay enlace «Ver reportes»)", () => {
    expect(readFileSync("src/app/admin/page.tsx", "utf8")).not.toContain('href="/admin/reportes"');
  });

  it("los tutoriales se agrupan por pestañas del menú", () => {
    const pestanas = ["Mesas y QR", "Productos", "Pedidos", "Cuentas y pagos", "Mi restaurante", "General"]; // US-169: «Mi restaurante → Equipo»
    for (const t of TUTORIALES_ADMIN) expect(pestanas).toContain(t.grupo);
  });
});

describe("rutas antiguas", () => {
  it("/admin/stock, /admin/para-llevar y /admin/reportes redirigen a su pestaña nueva (307, no permanente)", () => {
    expect(REDIRECCIONES_ADMIN).toEqual([
      { source: "/admin/stock", destination: "/admin/productos", permanent: false },
      { source: "/admin/para-llevar", destination: "/admin/mesas?vista=mostrador&abrir=opciones", permanent: false },
      { source: "/admin/reportes", destination: "/admin", permanent: false },
    ]);
  });

  it("next.config.ts las usa y ya no existen las páginas viejas", () => {
    expect(readFileSync("next.config.ts", "utf8")).toMatch(/redirects\(\)\s*{\s*return REDIRECCIONES_ADMIN;/);
    for (const vieja of ["src/app/admin/stock/page.tsx", "src/app/admin/para-llevar/page.tsx", "src/app/admin/reportes/page.tsx"]) {
      expect(() => readFileSync(vieja)).toThrow();
    }
  });
});

describe("pedidos: período (hora de Lima)", () => {
  // 28/11/2026 a las 22:30 de Lima = 29/11 03:30 UTC.
  const ahora = new Date("2026-11-29T03:30:00.000Z");

  it("Hoy es el día de Lima, no el de UTC", () => {
    expect(rangoPeriodo("hoy", ahora)).toEqual({ desde: "2026-11-28T05:00:00.000Z", hasta: "2026-11-29T05:00:00.000Z" });
  });
  it("Ayer termina donde empieza hoy", () => {
    expect(rangoPeriodo("ayer", ahora)).toEqual({ desde: "2026-11-27T05:00:00.000Z", hasta: "2026-11-28T05:00:00.000Z" });
  });
  it("7 y 30 días incluyen hoy", () => {
    expect(rangoPeriodo("7d", ahora).desde).toBe("2026-11-22T05:00:00.000Z");
    expect(rangoPeriodo("30d", ahora).desde).toBe("2026-10-30T05:00:00.000Z");
  });
  it("un período desconocido en la URL es «hoy»", () => {
    expect(leerPeriodo("7d")).toBe("7d");
    expect(leerPeriodo("1año")).toBe("hoy");
    expect(leerPeriodo(undefined)).toBe("hoy");
    expect(leerPeriodo(["ayer"])).toBe("hoy");
  });
});

describe("pedidos: estado y mesa", () => {
  const lista = [
    pedido({ id: "a", estado: "PENDING", mesaNumero: 4, creadoEn: "2026-11-28T15:00:00Z" }),
    pedido({ id: "b", estado: "READY", mesaNumero: 12, creadoEn: "2026-11-28T16:00:00Z" }),
    pedido({ id: "c", estado: "DELIVERED", mesaNumero: 4, creadoEn: "2026-11-28T17:00:00Z" }),
    pedido({ id: "d", estado: "CANCELLED", mesaNumero: null, modalidad: "TAKEAWAY", nombre: "Ana", creadoEn: "2026-11-28T18:00:00Z" }),
  ];

  it("agrupa los estados en los chips", () => {
    expect(["PENDING", "ACCEPTED", "IN_PROGRESS", "READY"].map((e) => grupoDeEstado(e as never))).toEqual(Array(4).fill("En curso"));
    expect(grupoDeEstado("DELIVERED")).toBe("Entregados");
    expect(grupoDeEstado("CANCELLED")).toBe("Cancelados");
  });

  it("filtra por chip y ordena del más reciente al más antiguo", () => {
    expect(filtrarPedidos(lista, { grupo: "Todos", busqueda: "" }).map((p) => p.id)).toEqual(["d", "c", "b", "a"]);
    expect(filtrarPedidos(lista, { grupo: "En curso", busqueda: "" }).map((p) => p.id)).toEqual(["b", "a"]);
    expect(filtrarPedidos(lista, { grupo: "Cancelados", busqueda: "" }).map((p) => p.id)).toEqual(["d"]);
  });

  it("busca por número de mesa exacto, «mesa 4», para llevar o nombre", () => {
    expect(filtrarPedidos(lista, { grupo: "Todos", busqueda: "4" }).map((p) => p.id)).toEqual(["c", "a"]);
    expect(filtrarPedidos(lista, { grupo: "Todos", busqueda: "Mesa 12" }).map((p) => p.id)).toEqual(["b"]);
    expect(filtrarPedidos(lista, { grupo: "Todos", busqueda: "1" }).map((p) => p.id)).toEqual([]); // no es la mesa 12
    expect(filtrarPedidos(lista, { grupo: "Todos", busqueda: "para llevar" }).map((p) => p.id)).toEqual(["d"]);
    expect(filtrarPedidos(lista, { grupo: "Todos", busqueda: "ána" }).map((p) => p.id)).toEqual(["d"]);
  });

  it("los chips cuentan con la búsqueda aplicada", () => {
    expect(contarPorGrupo(lista, "")).toEqual({ Todos: 4, "En curso": 2, Entregados: 1, Cancelados: 1 });
    expect(contarPorGrupo(lista, "4")).toEqual({ Todos: 2, "En curso": 1, Entregados: 1, Cancelados: 0 });
  });
});

describe("pedidos: método de pago", () => {
  const pago = (p: Partial<PagoPedido>): PagoPedido => ({ orderId: "a", sesionId: null, metodo: "CASH", estado: "CONFIRMED", ...p });
  it("muestra los métodos confirmados, sin repetir", () => {
    expect(textoPago([pago({}), pago({ metodo: "YAPE" }), pago({})], "DELIVERED")).toBe("Efectivo + Yape");
  });
  it("Yape anotado y sin confirmar = «Por verificar»; sin pagos = «Por cobrar» o «—» si se canceló", () => {
    expect(textoPago([pago({ metodo: "YAPE", estado: "PENDING" })], "READY")).toBe("Por verificar");
    expect(textoPago([pago({ estado: "FAILED" })], "READY")).toBe("Por cobrar");
    expect(textoPago([], "CANCELLED")).toBe("—");
  });
});

describe("pedidos: boleta", () => {
  const boleta = (b: Partial<BoletaPedido>): BoletaPedido => ({
    orderId: "a", sesionId: null, serie: "B001", numero: 123, estado: "EMITIDO",
    pdfUrl: "https://www.nubefact.com/cpe/abc.pdf", prueba: true, ...b,
  });

  it("EMITIDO → enlace «Ver boleta PDF (B001-123)» con etiqueta Prueba", () => {
    expect(vistaBoleta(boleta({}))).toEqual({
      tipo: "enlace", texto: "Ver boleta PDF (B001-123)", url: "https://www.nubefact.com/cpe/abc.pdf", prueba: true,
    });
  });
  it("PENDIENTE → «En proceso»; ERROR → «Con error»; sin boleta → «—»", () => {
    expect(vistaBoleta(boleta({ estado: "PENDIENTE", pdfUrl: null }))).toEqual({ tipo: "texto", texto: "En proceso" });
    expect(vistaBoleta(boleta({ estado: "ERROR", pdfUrl: null }))).toEqual({ tipo: "texto", texto: "Con error" });
    expect(vistaBoleta(null)).toEqual({ tipo: "texto", texto: "—" });
  });
  it("solo enlaza https: http, javascript: o un texto roto no se enlazan", () => {
    for (const url of ["http://x.pe/a.pdf", "javascript:alert(1)", "no es url", "https://usuario:clave@x.pe/a.pdf"]) {
      expect(enlaceSeguro(url)).toBeNull();
      expect(vistaBoleta(boleta({ pdfUrl: url }))).toEqual({ tipo: "texto", texto: "Con error" });
    }
  });
  it("la boleta se dibuja también en el detalle (servidor): sin manejadores de eventos", () => {
    const vista = readFileSync("src/features/pedidos/boleta-vista.tsx", "utf8");
    expect(vista).not.toMatch(/\bon[A-Z]\w*=/);
    expect(vista).toContain('rel="noopener noreferrer"');
    expect(vista).toContain('target="_blank"');
  });

  it("para llevar se busca por pedido; en mesa, la de su cuenta cubre todos sus pedidos", () => {
    const pedidos = [
      pedido({ id: "llevar", modalidad: "TAKEAWAY", mesaNumero: null }),
      pedido({ id: "m1", sesionId: "s1" }),
      pedido({ id: "m2", sesionId: "s1" }),
      pedido({ id: "m3", sesionId: "s2" }),
    ];
    const boletas = [boleta({ orderId: "llevar", numero: 1 }), boleta({ orderId: null, sesionId: "s1", numero: 2 })];
    const pagos: PagoPedido[] = [{ orderId: null, sesionId: "s1", metodo: "CARD", estado: "CONFIRMED" }];
    const filas = armarFilas(pedidos, pagos, boletas);
    expect(filas.map((f) => f.boleta.texto)).toEqual([
      "Ver boleta PDF (B001-1)", "Ver boleta PDF (B001-2)", "Ver boleta PDF (B001-2)", "—",
    ]);
    expect(filas.map((f) => f.pago)).toEqual(["Por cobrar", "Tarjeta", "Tarjeta", "Por cobrar"]);
  });
});

describe("productos y mesas en vivo", () => {
  const productos = [
    { id: "1", name: "Ceviche clásico", category_id: "fondo" },
    { id: "2", name: "Chicha morada", category_id: "bebidas" },
    { id: "3", name: "Ceviche mixto", category_id: "fondo" },
  ];
  it("filtra productos por categoría y por nombre sin tildes", () => {
    expect(filtrarProductos(productos, { categoria: "fondo", busqueda: "" }).map((p) => p.id)).toEqual(["1", "3"]);
    expect(filtrarProductos(productos, { categoria: "", busqueda: "CEVÍCHE m" }).map((p) => p.id)).toEqual(["3"]);
    expect(filtrarProductos(productos, { categoria: "bebidas", busqueda: "ceviche" })).toEqual([]);
  });
  it("resume las mesas en vivo", () => {
    expect(resumenMesasEnVivo([{ estado: "libre" }, { estado: "libre" }, { estado: "ocupada" }, { estado: "espera" }]))
      .toBe("2 libres · 1 ocupada · 1 espera pago");
  });
});
