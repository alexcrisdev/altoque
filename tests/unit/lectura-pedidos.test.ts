import { describe, expect, it, vi } from "vitest";
import { crearSeguimientoLlegadas } from "../../src/features/cocina/kds-logica";
import { crearColaLectura, sugerenciasAgruparPedidos, textoParaLeerPedido, textosDeLlegada } from "../../src/features/cocina/lectura-pedidos";
import type { PedidoCocina } from "../../src/features/cocina/tipos";

const ceviche = { productoId: "ceviche", nombre: "Ceviche", cantidad: 2, observacion: null };
const pedido: PedidoCocina = {
  id: "a", numero: 12, creadoEn: "2026-11-29T12:00:00Z", estado: "IN_PROGRESS",
  modalidad: "DINE_IN", asistido: false, mesaNumero: 3, nombreCliente: "Nombre privado",
  items: [ceviche], incidenciasAbiertas: [],
};
const alergia = { respuesta: "YES", alergenos: ["MARISCOS"], detalle: "Evitar trazas" } as const;

describe("lectura de pedidos", () => {
  it("dice la mesa, las porciones y la alergia", () => {
    expect(textoParaLeerPedido({ ...pedido, alergia: { ...alergia, alergenos: ["MARISCOS"] } }))
      .toBe("Nuevo: Mesa 3, 2 de Ceviche. Atención, alergia a Mariscos — Evitar trazas.");
  });

  it("dice para llevar sin leer el nombre del cliente", () => {
    expect(textoParaLeerPedido({ ...pedido, modalidad: "TAKEAWAY", mesaNumero: null }))
      .toBe("Nuevo: Para llevar, 2 de Ceviche.");
  });

  it("anuncia una sola vez los pedidos nuevos en preparación", () => {
    const observar = crearSeguimientoLlegadas();
    const nuevo = { ...pedido, id: "b" };
    expect(observar([pedido])).toEqual([]);
    expect(observar([pedido, nuevo, nuevo])).toEqual([nuevo]);
    expect(observar([{ ...nuevo, estado: "READY" }])).toEqual([]);
    expect(observar([nuevo])).toEqual([]);
  });

  it("describe hasta tres pedidos en orden y resume los demás", () => {
    const pedidos = [1, 2, 3, 4, 5].map((mesaNumero) => ({
      ...pedido, mesaNumero, items: [{ ...ceviche, cantidad: 1 }],
    }));
    expect(textosDeLlegada(pedidos)).toEqual([
      "Nuevo: Mesa 1, un Ceviche.",
      "Nuevo: Mesa 2, un Ceviche.",
      "Nuevo: Mesa 3, un Ceviche. Y 2 pedidos más.",
    ]);
  });

  it("usa el tono ante un error de voz y hace una pausa antes del siguiente pedido", () => {
    vi.useFakeTimers();
    try {
      const emitir = vi.fn<(texto: string, terminar: () => void, error: () => void) => void>();
      const tono = vi.fn();
      const cola = crearColaLectura(emitir);
      cola.agregar(["pedido uno", "pedido dos"], tono);
      const [, terminar, error] = emitir.mock.calls[0];
      error();
      terminar();
      expect(tono).toHaveBeenCalledOnce();
      expect(emitir).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(300);
      expect(emitir.mock.calls[1][0]).toBe("pedido dos");
      cola.cancelar();
      emitir.mock.calls[1][2]();
      expect(tono).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("agrupación de platos", () => {
  it("suma cantidades de pedidos pendientes y evita preparaciones especiales", () => {
    expect(sugerenciasAgruparPedidos([
      pedido,
      { ...pedido, id: "b", items: [{ ...ceviche, cantidad: 1 }] },
      { ...pedido, id: "c", estado: "READY" },
      { ...pedido, id: "d", alergia: { ...alergia, alergenos: ["MARISCOS"] } },
      { ...pedido, id: "e", items: [{ ...ceviche, observacion: "Sin ají" }] },
      { ...pedido, id: "f", items: [{ ...ceviche, productoId: "otro", cantidad: 1 }] },
    ])).toEqual([{ clave: "ceviche", nombre: "Ceviche", cantidad: 3 }]);
  });
});
