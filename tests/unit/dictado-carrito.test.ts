import { describe, expect, it } from "vitest";
import { aplicarLineasDictadas } from "../../src/features/ia/dictado/carrito";
import type { Producto } from "../../src/features/carta/tipos";

const producto = { id: "a", name: "Ceviche mixto", available: true, price: 20 } as Producto;
const linea = { productoId: "a", cantidad: 2, observacion: null };

describe("aplicar líneas dictadas al carrito", () => {
  it("agrega exactamente dos unidades con el ID validado", () => {
    expect(aplicarLineasDictadas([], [linea], [producto])).toEqual({ ok: true, items: [linea] });
  });
  it("avisa y no modifica el carrito cuando no hay suficiente stock", () => {
    const inicial = [{ productoId: "otro", cantidad: 1, observacion: null }];
    expect(aplicarLineasDictadas(inicial, [linea], [{ ...producto, quedan: 1 }])).toMatchObject({ ok: false, motivo: expect.stringContaining("Quedan 1") });
    expect(inicial).toHaveLength(1);
  });
  it("rechaza ID desconocido, carrito vacío y cantidades inválidas", () => {
    expect(aplicarLineasDictadas([], [], [producto]).ok).toBe(false);
    expect(aplicarLineasDictadas([], [{ ...linea, productoId: "inventado" }], [producto]).ok).toBe(false);
    expect(aplicarLineasDictadas([], [{ ...linea, cantidad: 21 }], [producto]).ok).toBe(false);
  });
});
