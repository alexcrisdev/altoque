import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

// US-164 (revisión Sprint 12): los errores de la base al cambiar una línea se explican, no quedan
// en «No pudimos actualizar el plato».
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../src/features/auth/sesion", () => ({ obtenerSesion: vi.fn() }));
vi.mock("../../src/features/pedidos/lineas-servidor", () => ({ guardarEstadoLinea: vi.fn() }));

import { obtenerSesion } from "../../src/features/auth/sesion";
import { guardarEstadoLinea } from "../../src/features/pedidos/lineas-servidor";
import { cambiarEstadoLinea } from "../../src/features/pedidos/lineas-actions";
import { mensajeErrorEstado } from "../../src/features/pedidos/estados";
import { mensajeErrorModificacion } from "../../src/features/pedidos/modificacion";

const PEDIDO = "4d87610c-8e36-4e18-a588-4c6bf9be42cd";
const LINEA = "5e98721d-9f47-4f29-b699-5d7c0acf53de";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(obtenerSesion).mockResolvedValue({
    usuario: { id: "u" }, membresias: [{ restaurantId: "r", branchId: null, rol: "WAITER" }, { restaurantId: "r", branchId: null, rol: "KITCHEN" }],
  } as never);
});

describe("cambiarEstadoLinea: mensajes de error", () => {
  it.each([
    ["ORDER_AWAITS_PAYMENT", "DELIVERED", "Este pedido aún no está pagado: cóbralo antes de entregar."],
    ["ORDER_ITEM_NOT_FOUND", "READY", "Ese plato ya no existe en el pedido; recarga."],
    ["ORDER_PARTIALLY_PROCESSED", "READY", "Parte del pedido ya se preparó o entregó; no se puede modificar."],
    ["UNDO_EXPIRED", "READY", "Ya pasaron los cinco minutos para deshacer. El pedido sigue listo."],
  ] as const)("%s → mensaje claro", async (codigo, estado, mensaje) => {
    vi.mocked(guardarEstadoLinea).mockResolvedValue({ error: { message: codigo } } as never);
    expect(await cambiarEstadoLinea(PEDIDO, LINEA, estado)).toEqual({ ok: false, mensaje });
  });

  it("un error desconocido sigue con el mensaje genérico", async () => {
    vi.mocked(guardarEstadoLinea).mockResolvedValue({ error: { message: "algo raro" } } as never);
    expect(await cambiarEstadoLinea(PEDIDO, LINEA, "READY")).toEqual({ ok: false, mensaje: "No pudimos actualizar el plato." });
  });
});

describe("modificar pedido", () => {
  it("ORDER_PARTIALLY_PROCESSED se explica (antes: «No se guardó el cambio (error …)»)", () => {
    expect(mensajeErrorModificacion("ORDER_PARTIALLY_PROCESSED")).toBe("Parte del pedido ya se preparó o entregó; no se puede modificar.");
    expect(mensajeErrorEstado("ORDER_PARTIALLY_PROCESSED")).toBe(mensajeErrorModificacion("ORDER_PARTIALLY_PROCESSED"));
    // La acción de modificar lo reconoce en la respuesta de la base (lista `codigos`).
    expect(readFileSync("src/features/pedidos/modificar-actions.ts", "utf8")).toMatch(/const codigos = \[[^\]]*"ORDER_PARTIALLY_PROCESSED"/);
  });
});
