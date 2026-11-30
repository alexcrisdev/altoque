import { describe, expect, it } from "vitest";
import { coincidenciaExacta, prepararDictado, simularDictado, validarDictado } from "../../src/features/ia/dictado/reglas";

const productos = [{ id: "a", name: "ceviche", available: true }, { id: "b", name: "chicha", available: false }];

describe("dictado del mesero", () => {
  it("oculta palabras desconocidas, correo y teléfono", () => {
    const resultado = prepararDictado("dos ceviches para María maria@example.com 987654321", productos);
    expect(resultado.ocultado).toBe(true);
    expect(resultado.texto).not.toMatch(/María|maria@example|987654321/);
    expect(resultado.codificado).not.toMatch(/María|maria@example|987654321|ceviches/i);
  });
  it("separa los fragmentos omitidos y protege datos personales", () => {
    const resultado = prepararDictado("dos ceviches con dragón azul y unicornio para ana@example.com", productos);
    expect(resultado.fragmentos).toEqual(["dragón azul", "unicornio", "[correo]"]);
    expect(resultado.codificado).not.toContain("dragón");
  });
  it("descarta productos inventados, agotados y cantidades fuera de rango", () => {
    const resultado = validarDictado({ items: [
      { productoId: "a", cantidad: 2, observacion: null },
      { productoId: "inventado", cantidad: 1, observacion: null },
      { productoId: "b", cantidad: 1, observacion: null },
      { productoId: "a", cantidad: 21, observacion: null },
      { productoId: "a", cantidad: 0, observacion: null },
    ], noReconocido: [] }, productos);
    expect(resultado).toEqual({ items: [{ productoId: "a", cantidad: 2, observacion: null }], pendiente: true });
  });
  it("simula un pedido con texto sin usar voz ni red", () => {
    expect(simularDictado("2 ceviches", productos).items).toEqual([{ productoId: "a", cantidad: 2, observacion: null }]);
  });
  it("reconoce exactamente dos ceviches mixtos en plural", () => {
    const carta = [{ id: "ceviche-mixto", name: "Ceviche mixto", available: true }];
    expect(simularDictado("2 ceviches mixtos", carta).items).toEqual([{ productoId: "ceviche-mixto", cantidad: 2, observacion: null }]);
  });
  it("no supone una coincidencia si el nombre es ambiguo o la cantidad es inválida", () => {
    const carta = [{ id: "a", name: "Ceviche mixto", available: true }, { id: "b", name: "Ceviche mixto", available: true }];
    expect(coincidenciaExacta("2 ceviches mixtos", carta)).toBeNull();
    expect(coincidenciaExacta("21 ceviches mixtos", carta.slice(0, 1))).toBeNull();
    expect(coincidenciaExacta("2 ceviches mixtos sin sal", carta.slice(0, 1))).toBeNull();
  });
  it("conserva los números del nombre de un producto de la carta", () => {
    const carta = [{ id: "c", name: "Inca Kola 500 ml", available: true }];
    expect(simularDictado(prepararDictado("1 Inca Kola 500 ml", carta).texto, carta).items)
      .toEqual([{ productoId: "c", cantidad: 1, observacion: null }]);
  });
  it.each([0, 21, -1, 1.5])("rechaza la cantidad %s aunque el producto exista", (cantidad) => {
    expect(validarDictado({ items: [{ productoId: "a", cantidad, observacion: null }], noReconocido: [] }, productos))
      .toEqual({ items: [], pendiente: true });
  });
});
