import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { interpretarComando, pedidosSugeridos, prepararConsultaVoz } from "../../src/features/cocina/comandos-voz";
import type { PedidoCocina } from "../../src/features/cocina/tipos";

const datos = vi.hoisted(() => ({
  sesion: vi.fn(),
  listar: vi.fn(),
  cambiar: vi.fn(),
  reservar: vi.fn(),
  consultaIA: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("../../src/features/auth/sesion", () => ({ requerirPanel: datos.sesion }));
vi.mock("../../src/features/cocina/pedidos-cocina", () => ({ listarPedidosCocina: datos.listar }));
vi.mock("../../src/features/pedidos/estado-actions", () => ({ cambiarEstadoPedido: datos.cambiar }));
vi.mock("../../src/features/pedidos/vencimiento-datos", () => ({}));
vi.mock("../../src/features/ia/uso", () => ({ reservarConsulta: datos.reservar, anotarTokens: vi.fn() }));
vi.mock("../../src/features/ia/claude", async (importar) => {
  const real = await importar<typeof import("../../src/features/ia/claude")>();
  return { ...real, preguntarAClaude: datos.consultaIA.mockImplementation(real.preguntarAClaude) };
});

import { sugerirPedidoPorVoz } from "../../src/features/cocina/voz-kds-actions";

const pedido: PedidoCocina = {
  id: "a", numero: 12, creadoEn: "2026-11-29T12:00:00Z", estado: "IN_PROGRESS",
  modalidad: "DINE_IN", mesaNumero: 4, asistido: false, nombreCliente: "Luisa Apellido",
  items: [{ nombre: "Ceviche", cantidad: 1, observacion: "Llamar a Luisa" }], incidenciasAbiertas: [],
};
const segundo = { ...pedido, id: "b", numero: 13 };

describe("comandos de cocina", () => {
  it("entiende números hablados y muestra todos los pedidos de la mesa", () => {
    expect(interpretarComando("Mesa cuatro, listo.", [pedido, segundo])).toMatchObject({ ids: ["a", "b"] });
    expect(interpretarComando("Pedido 13 listo", [pedido, segundo])).toMatchObject({ ids: ["b"] });
  });

  it("descarta negaciones y pedidos que ya están listos", () => {
    expect(interpretarComando("Mesa 4 no está lista", [pedido])).toMatchObject({ ids: [] });
    expect(interpretarComando("Mesa 4 listo", [{ ...pedido, estado: "READY" }])).toMatchObject({ ids: [] });
  });

  it("entiende la frase completa de pedido listo y pide elegir si la mesa tiene dos", () => {
    expect(interpretarComando("El pedido número 12 ya está listo", [pedido, segundo])).toMatchObject({ ids: ["a"] });
    expect(interpretarComando("La mesa cuatro ya está lista", [pedido, segundo])).toMatchObject({ ids: ["a", "b"] });
  });

  it("reconstruye el texto sin nombres, teléfonos, correos u observaciones", () => {
    expect(prepararConsultaVoz("Terminé el ceviche de Luisa Apellido, mesa 4, contacto luisa@example.com 987654321", [pedido]))
      .toEqual({
        frase: "termine mesa 4", platosMencionados: ["Ceviche"],
        pedidos: [{ numero: 12, mesa: 4, productos: ["Ceviche"] }],
      });
  });

  it("descarta números inventados y formas de respuesta inválidas", () => {
    expect(pedidosSugeridos({ numeros: [999, 12, 12, 13] }, [pedido, { ...segundo, estado: "READY" }])).toEqual(["a"]);
    expect(pedidosSugeridos({ numeros: ["12"] }, [pedido])).toEqual([]);
  });
});

describe("acción de Toqui en cocina", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("IA_SIMULADA", "1");
    datos.sesion.mockResolvedValue({ restauranteId: "restaurante-cocina", usuario: { id: "cocinero" } });
    datos.listar.mockResolvedValue([pedido, segundo]);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("consulta el restaurante de la sesión y sugiere sin cambiar nada", async () => {
    await expect(sugerirPedidoPorVoz("Terminé de preparar el pedido número 12")).resolves.toEqual({ ids: ["a"] });
    expect(datos.sesion).toHaveBeenCalledWith("cocina");
    expect(datos.listar).toHaveBeenCalledWith("restaurante-cocina", expect.any(Number));
    expect(datos.consultaIA).toHaveBeenCalledOnce();
    expect(datos.cambiar).not.toHaveBeenCalled();
    expect(datos.reservar).not.toHaveBeenCalled();
  });

  it("resuelve la frase que falló en el navegador sin consultar a Claude", async () => {
    datos.listar.mockResolvedValue([{ ...pedido, numero: 2 }]);
    await expect(sugerirPedidoPorVoz("El pedido número 2 ya está listo")).resolves.toMatchObject({ ids: ["a"] });
    expect(datos.consultaIA).not.toHaveBeenCalled();
    expect(datos.cambiar).not.toHaveBeenCalled();
  });

  it("sale antes de consultar pedidos cuando falla la validación del rol", async () => {
    datos.sesion.mockRejectedValueOnce(new Error("Acceso denegado"));
    await expect(sugerirPedidoPorVoz("El ceviche está listo")).rejects.toThrow("Acceso denegado");
    expect(datos.listar).not.toHaveBeenCalled();
  });

  it("conserva el camino manual si falla la consulta", async () => {
    datos.listar.mockRejectedValueOnce(new Error("Sin conexión"));
    await expect(sugerirPedidoPorVoz("El ceviche está listo")).resolves.toMatchObject({
      ids: [], mensaje: expect.stringContaining("en el tablero"),
    });
  });
});
