import { beforeEach, describe, expect, it, vi } from "vitest";

const { sesion, carta, preguntar } = vi.hoisted(() => ({ sesion: vi.fn(), carta: vi.fn(), preguntar: vi.fn() }));
vi.mock("@/features/auth/sesion", () => ({ obtenerSesion: sesion }));
vi.mock("@/features/carta/carta", () => ({ obtenerCarta: carta }));
vi.mock("../../src/features/ia/claude", () => ({ preguntarAClaude: preguntar }));

import { interpretarDictado } from "../../src/features/ia/dictado/actions";

const producto = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Ceviche mixto", available: true };
const respuesta = (items: unknown[], noReconocido: string[] = []) => ({
  ok: true, texto: JSON.stringify({ items, noReconocido }), tokens: { entrada: 0, salida: 0 }, simulada: true,
});

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue({ usuario: { id: "mesero" }, membresias: [{ rol: "WAITER", restaurantId: "restaurante" }] });
  carta.mockResolvedValue({ productos: [producto] });
});

describe("respuesta estructurada del dictado", () => {
  it("transforma el JSON de un producto disponible con su ID y cantidad", async () => {
    preguntar.mockResolvedValue(respuesta([{ productoId: producto.id, cantidad: 2, observacion: null }]));
    expect(await interpretarDictado("2 Ceviche mixto")).toMatchObject({ ok: true, items: [{ productoId: producto.id, cantidad: 2, observacion: null }] });
  });

  it.each([
    ["sin productos", respuesta([], ["ceviche"])],
    ["con ID inventado", respuesta([{ productoId: "inventado", cantidad: 2, observacion: null }])],
    ["con JSON inválido", { ok: true, texto: "{", simulada: true }],
  ])("conserva el texto en la pantalla si la respuesta viene %s", async (_caso, valor) => {
    preguntar.mockResolvedValue(valor);
    expect(await interpretarDictado("2 Ceviche mixto con salsa")).toMatchObject({ ok: false });
  });

  it("mantiene la revisión visible cuando solo una parte de la respuesta es válida", async () => {
    preguntar.mockResolvedValue(respuesta([{ productoId: producto.id, cantidad: 2, observacion: null }, { productoId: "inventado", cantidad: 1, observacion: null }]));
    expect(await interpretarDictado("2 Ceviche mixto y otra cosa")).toMatchObject({ ok: true, pendiente: true, items: [{ productoId: producto.id }] });
  });

  it("corrige un ID o cantidad equivocados si el pedido completo identifica un producto único", async () => {
    preguntar.mockResolvedValue(respuesta([{ productoId: producto.id, cantidad: 1, observacion: null }]));
    expect(await interpretarDictado("2 ceviches mixtos")).toMatchObject({ ok: true, items: [{ productoId: producto.id, cantidad: 2 }] });
  });
});
