import { beforeEach, describe, expect, it, vi } from "vitest";

// US-155 (personalizable): obtenerDashboard solo hace las consultas de las tarjetas visibles.
// Todas las consultas son falsas: se cuenta cuáles se llaman.
vi.mock("server-only", () => ({}));
vi.mock("../../src/lib/supabase/server", () => ({ crearClienteServidor: vi.fn() }));
vi.mock("../../src/features/dashboard/panel-vivo", () => ({
  pagosDelRango: vi.fn(async () => []),
  pedidosDelRango: vi.fn(async () => 0),
  mesas: vi.fn(async () => ({ mesas: [], esperandoPago: 0 })),
  stock: vi.fn(async () => ({ bajo: [], agotados: [] })),
}));
vi.mock("../../src/features/dashboard/pedidos-de-prueba", () => ({
  obtenerIdsPedidosDePrueba: vi.fn(async () => new Set<string>()),
  esPedidoDePrueba: () => false,
  ConsultaPedidosDePruebaError: class extends Error {},
}));
vi.mock("../../src/features/dashboard/satisfaccion", () => ({ obtenerSatisfaccion: vi.fn(async () => ({ servicio: 4.5 })) }));
vi.mock("../../src/features/dashboard/tendencias", () => ({ obtenerTendencias: vi.fn(async () => ({ productos: [] })) }));
vi.mock("../../src/features/dashboard/tiempos-cocina", () => ({ obtenerTiemposCocina: vi.fn(async () => ({ total: null })) }));

import { obtenerDashboard } from "../../src/features/dashboard/dashboard";
import { mesas, pagosDelRango, pedidosDelRango, stock } from "../../src/features/dashboard/panel-vivo";
import { obtenerIdsPedidosDePrueba } from "../../src/features/dashboard/pedidos-de-prueba";
import { obtenerSatisfaccion } from "../../src/features/dashboard/satisfaccion";
import { obtenerTendencias } from "../../src/features/dashboard/tendencias";
import { obtenerTiemposCocina } from "../../src/features/dashboard/tiempos-cocina";
import { leerPeriodo, type Periodo } from "../../src/features/dashboard/periodo-logica";
import { COMPLETO, consultasNecesarias, tarjetasVisibles, vista, type IdTarjeta } from "../../src/features/dashboard/tarjetas";

// Cliente falso de Supabase: cualquier cadena de consulta termina en { data: [], error: null, count: 0 }.
function clienteFalso() {
  const resultado = { data: [], error: null, count: 0 };
  const cadena: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "lt", "gt", "gte", "order", "limit", "is", "neq"]) cadena[m] = () => cadena;
  cadena.overrideTypes = async () => resultado;
  cadena.then = (ok: (v: unknown) => unknown) => Promise.resolve(resultado).then(ok);
  return { from: vi.fn(() => cadena) };
}

const AHORA = Date.parse("2026-11-29T18:05:00Z");
const periodo = (p: Record<string, string>): Periodo => { const r = leerPeriodo(p, AHORA); if (!r.ok) throw new Error(); return r.periodo; };
const llamadas = () => ({
  ventas: vi.mocked(pagosDelRango).mock.calls.length,
  pedidos: vi.mocked(pedidosDelRango).mock.calls.length,
  cocina: vi.mocked(obtenerTiemposCocina).mock.calls.length,
  satisfaccion: vi.mocked(obtenerSatisfaccion).mock.calls.length,
  platos: vi.mocked(obtenerTendencias).mock.calls.length,
  vivo: vi.mocked(mesas).mock.calls.length + vi.mocked(stock).mock.calls.length,
  pruebas: vi.mocked(obtenerIdsPedidosDePrueba).mock.calls.length,
});
async function consultar(tarjetas: readonly IdTarjeta[], p: Periodo) {
  const cliente = clienteFalso();
  await obtenerDashboard("rest-1", p, AHORA, cliente as never, consultasNecesarias(tarjetasVisibles(tarjetas, p.tipo)));
  return { ...llamadas(), tablas: cliente.from.mock.calls.length };
}

beforeEach(() => { vi.clearAllMocks(); });

describe("US-155 · obtenerDashboard consulta solo lo visible", () => {
  it("vista «Ventas» en 7 días: ventas, pedidos y platos; ni cocina, ni satisfacción, ni lo de Hoy", async () => {
    expect(await consultar(vista("ventas"), periodo({ periodo: "7d" }))).toMatchObject({
      ventas: 2, pedidos: 2, platos: 1, cocina: 0, satisfaccion: 0, vivo: 0, pruebas: 1,
    });
  });

  it("vista «Cocina» en Hoy: cocina y lo de Hoy; en 30 días solo cocina", async () => {
    expect(await consultar(vista("cocina"), periodo({}))).toMatchObject({ cocina: 2, vivo: 2, ventas: 0, pedidos: 0, platos: 0, satisfaccion: 0 });
    vi.clearAllMocks();
    expect(await consultar(vista("cocina"), periodo({ periodo: "30d" }))).toMatchObject({ cocina: 2, vivo: 0 });
  });

  it("solo el mapa de calor: ninguna consulta (ni siquiera los pedidos de prueba)", async () => {
    expect(await consultar(["mapa-calor", "como-se-calculan"], periodo({ periodo: "7d" }))).toEqual({
      ventas: 0, pedidos: 0, cocina: 0, satisfaccion: 0, platos: 0, vivo: 0, pruebas: 0, tablas: 0,
    });
  });

  it("«Completo» en Hoy consulta todo, como antes", async () => {
    expect(await consultar(COMPLETO, periodo({}))).toMatchObject({ ventas: 2, pedidos: 2, cocina: 2, satisfaccion: 2, platos: 1, vivo: 2 });
  });
});
