import { describe, expect, it } from "vitest";
import { enLotes, leerPorIds, sinRepetidos, TAM_LOTE_IDS, TAM_PAGINA, type PaginaPorIds } from "../../src/features/pedidos/lectura-por-lotes";
import { armarFilas, type PagoPedido, type PedidoBase } from "../../src/features/pedidos/pedidos-lista-logica";

// Revisión Sprint 12 (US-157): pagos y boletas de la lista de Pedidos sin el corte de 1000 filas.
type FilaPago = { id: string; order_id: string; method: PagoPedido["metodo"]; status: PagoPedido["estado"] };

// Simula PostgREST: filtra por los ids del lote y NUNCA devuelve más de 1000 filas por respuesta.
function baseSimulada(filas: FilaPago[], llamadas: { lote: number; desde: number }[] = []): PaginaPorIds<FilaPago> {
  return async (lote, desde, hasta) => {
    llamadas.push({ lote: lote.length, desde });
    const del = filas.filter((f) => lote.includes(f.order_id)).sort((a, b) => a.id.localeCompare(b.id));
    return { data: del.slice(desde, Math.min(hasta + 1, desde + 1000)), error: null };
  };
}

describe("lectura por lotes", () => {
  it("parte los ids en lotes de 200", () => {
    const ids = Array.from({ length: 450 }, (_, i) => `p${i}`);
    expect(enLotes(ids).map((l) => l.length)).toEqual([TAM_LOTE_IDS, TAM_LOTE_IDS, 50]);
    expect(enLotes([])).toEqual([]);
  });

  it("con más de 1000 pagos, ningún pedido queda «Por cobrar»", async () => {
    // 500 pedidos (el máximo de la lista) con 3 pagos confirmados cada uno: 1500 pagos.
    const pedidos: PedidoBase[] = Array.from({ length: 500 }, (_, i) => ({
      id: `pedido-${String(i).padStart(3, "0")}`, numero: i + 1, fecha: "2026-11-30", creadoEn: "2026-11-30T17:00:00Z",
      modalidad: "TAKEAWAY", estado: "DELIVERED", mesaNumero: null, nombre: null, telefono: null,
      totalCentimos: 1000, unidades: 1, sesionId: null,
    }));
    const filas: FilaPago[] = pedidos.flatMap((p) => [0, 1, 2].map((n) => ({ id: `${p.id}-${n}`, order_id: p.id, method: "YAPE" as const, status: "CONFIRMED" as const })));
    expect(filas.length).toBeGreaterThan(1000);

    const llamadas: { lote: number; desde: number }[] = [];
    const leidas = await leerPorIds(pedidos.map((p) => p.id), baseSimulada(filas, llamadas));
    expect(leidas).toHaveLength(1500);
    // 3 lotes (200, 200, 100 ids): ninguno llega a 1000 filas, así que una página cada uno.
    expect(llamadas.map((l) => l.lote).sort((a, b) => a - b)).toEqual([100, 200, 200]);

    const pagos: PagoPedido[] = leidas.map((f) => ({ orderId: f.order_id, sesionId: null, metodo: f.method, estado: f.status }));
    const resultado = armarFilas(pedidos, pagos, []);
    expect(resultado.filter((f) => f.pago !== "Yape")).toEqual([]);
  });

  it("si un lote pasa de 1000 filas, sigue pidiendo páginas hasta agotarlo", async () => {
    const filas: FilaPago[] = Array.from({ length: 2345 }, (_, i) => ({
      id: `pago-${String(i).padStart(5, "0")}`, order_id: `pedido-${i % 10}`, method: "CASH", status: "CONFIRMED",
    }));
    const llamadas: { lote: number; desde: number }[] = [];
    const leidas = await leerPorIds(Array.from({ length: 10 }, (_, i) => `pedido-${i}`), baseSimulada(filas, llamadas));
    expect(leidas).toHaveLength(2345);
    expect(llamadas.map((l) => l.desde)).toEqual([0, TAM_PAGINA, 2 * TAM_PAGINA]);
  });

  it("no pide nada sin ids, ignora vacíos y repetidos, y propaga el error de la base", async () => {
    const llamadas: { lote: number; desde: number }[] = [];
    expect(await leerPorIds([null, undefined, ""], baseSimulada([], llamadas))).toEqual([]);
    expect(llamadas).toEqual([]);
    await leerPorIds(["a", "a", null, "b"], baseSimulada([], llamadas));
    expect(llamadas).toEqual([{ lote: 2, desde: 0 }]);
    await expect(leerPorIds(["a"], async () => ({ data: null, error: { code: "57014" } }))).rejects.toMatchObject({ codigo: "57014" });
  });

  it("un pago que llegó por el pedido y por la cuenta se cuenta una vez", () => {
    const pago = { id: "x", order_id: "p1" };
    expect(sinRepetidos([pago, { ...pago }, { id: "y", order_id: "p2" }]).map((p) => p.id)).toEqual(["x", "y"]);
  });
});
