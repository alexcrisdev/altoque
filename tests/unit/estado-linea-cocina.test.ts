import { describe, expect, it } from "vitest";
import { estadoDelPedidoPorLineas, type EstadoLinea } from "../../src/features/pedidos/lineas-pedido";
import { interpretarLineaPorVoz } from "../../src/features/cocina/comandos-voz";
import type { PedidoCocina } from "../../src/features/cocina/tipos";

describe("US-164 · estados por plato", () => {
  const escenarios: [EstadoLinea[], string][] = [
    [[], "IN_PROGRESS"],
    [["READY", "PENDING"], "IN_PROGRESS"],
    [["READY", "DELIVERED"], "READY"],
    [["READY", "READY"], "READY"],
    [["DELIVERED", "DELIVERED"], "DELIVERED"],
  ];
  it.each(escenarios)("con líneas %j queda %s", (lineas, estado) => {
    expect(estadoDelPedidoPorLineas(lineas)).toBe(estado);
  });

  const pedido: PedidoCocina = {
    id: "pedido", numero: 12, estado: "IN_PROGRESS", creadoEn: "", modalidad: "DINE_IN",
    mesaNumero: 4, nombreCliente: null, asistido: false, porLineas: true, incidenciasAbiertas: [],
    items: [
      { id: "ceviche", nombre: "Ceviche clásico", estado: "PENDING", cantidad: 1, observacion: null },
      { id: "lomo", nombre: "Lomo saltado", estado: "READY", cantidad: 1, observacion: null },
    ],
  };
  it("reconoce solo un plato pendiente de la mesa solicitada", () => {
    expect(interpretarLineaPorVoz("Mesa 4, ceviche listo", [pedido])).toEqual([
      { pedidoId: "pedido", lineaId: "ceviche" },
    ]);
    expect(interpretarLineaPorVoz("Mesa 4, lomo listo", [pedido])).toEqual([]);
    expect(interpretarLineaPorVoz("Mesa 5, ceviche listo", [pedido])).toEqual([]);
    expect(interpretarLineaPorVoz("Mesa 4 listo", [pedido])).toBeNull();
  });
  it("devuelve ambas opciones cuando coinciden dos pedidos de la misma mesa", () => {
    expect(interpretarLineaPorVoz("Mesa 4, ceviche listo", [pedido, { ...pedido, id: "otro" }])).toEqual([
      { pedidoId: "pedido", lineaId: "ceviche" }, { pedidoId: "otro", lineaId: "ceviche" },
    ]);
  });
});
