import { beforeEach, expect, it, vi } from "vitest";

const { mesas, pedidos, cliente, rpc } = vi.hoisted(() => ({
  mesas: vi.fn(), pedidos: vi.fn(), cliente: vi.fn(), rpc: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/features/mesero/sesiones", () => ({ listarMesasConSesion: mesas }));
vi.mock("@/features/mesero/pedidos-activos", () => ({ listarPedidosActivos: pedidos }));
vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: cliente }));
import { consultarEstadoMesas } from "../../src/features/ia/toqui-mesero/datos";

beforeEach(() => {
  vi.clearAllMocks();
  cliente.mockResolvedValue({ rpc });
  mesas.mockResolvedValue([
    { id: "m1", numero: 1, sesion: { id: "s1", abiertaDesde: "2026-11-30T11:55:00Z" } },
    { id: "m2", numero: 2, sesion: null },
  ]);
  pedidos.mockResolvedValue([
    { modalidad: "DINE_IN", mesaId: "m1", numero: 7, estado: "IN_PROGRESS", lineas: [{ estado: "READY" }] },
    { modalidad: "TAKEAWAY", mesaId: "m1", numero: 8, estado: "READY" },
    { modalidad: "DINE_IN", mesaId: "m2", numero: 9, estado: "READY" },
  ]);
  rpc.mockResolvedValue({ error: null, data: [
    { mesa_numero: 1, mesa_sesion_id: "s1", numero: 10 },
    { mesa_numero: 1, mesa_sesion_id: "vieja", numero: 11 },
  ] });
});

it("consulta el resultado de caja autorizado para el restaurante y excluye sesiones antiguas y mesas cerradas", async () => {
  expect(await consultarEstadoMesas("restaurante", Date.parse("2026-11-30T12:00:00Z"))).toEqual({
    pagosEnCaja: [{ mesa: 1, pedido: 10 }], listos: [{ mesa: 1, pedido: 7 }], habilitadas: [1],
  });
  expect(rpc).toHaveBeenCalledWith("listar_solicitudes_pago_mesero", { p_restaurante: "restaurante" });
  expect(mesas).toHaveBeenCalledWith("restaurante");
  expect(pedidos).toHaveBeenCalledWith("restaurante", true);
});

it("revisión Sprint 12: un pedido PENDING (sin pagar) con una línea READY no cuenta como listo", async () => {
  pedidos.mockResolvedValue([
    { modalidad: "DINE_IN", mesaId: "m1", numero: 20, estado: "PENDING", lineas: [{ estado: "READY" }] },
    { modalidad: "DINE_IN", mesaId: "m1", numero: 21, estado: "IN_PROGRESS", lineas: [{ estado: "PENDING" }, { estado: "READY" }] },
    { modalidad: "DINE_IN", mesaId: "m1", numero: 22, estado: "IN_PROGRESS", lineas: [{ estado: "PENDING" }] },
  ]);
  expect((await consultarEstadoMesas("restaurante")).listos).toEqual([{ mesa: 1, pedido: 21 }]);
});

it("propaga errores de lectura sin inventar un resultado vacío", async () => {
  rpc.mockResolvedValue({ error: { code: "fallo" }, data: null });
  await expect(consultarEstadoMesas("restaurante")).rejects.toThrow();
});

it.each([
  ["con saldo pendiente", [{ mesa_numero: 1, mesa_sesion_id: "s1", numero: 10 }], [{ mesa: 1, pedido: 10 }]],
  ["ya pagadas", [], []],
  ["con pago en curso", [], []],
])("respeta las solicitudes %s devueltas por la función de base de datos", async (_caso, data, esperado) => {
  rpc.mockResolvedValue({ error: null, data });
  expect((await consultarEstadoMesas("restaurante")).pagosEnCaja).toEqual(esperado);
  expect(rpc).toHaveBeenCalledWith("listar_solicitudes_pago_mesero", { p_restaurante: "restaurante" });
});
