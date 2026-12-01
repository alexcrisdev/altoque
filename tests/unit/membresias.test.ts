import { describe, expect, it } from "vitest";
import { membresiaDelPanel, ordenarMembresias } from "../../src/features/auth/membresias";
import { readFileSync } from "node:fs";

// Revisión Sprint 12 (US-169): con varios restaurantes, la membresía se elige igual siempre.
const A = "10000000-0000-0000-0000-00000000000a";
const B = "10000000-0000-0000-0000-00000000000b";
const vieja = { restaurantId: B, branchId: null, rol: "OWNER", desde: "2026-10-01T00:00:00Z" };
const nueva = { restaurantId: A, branchId: null, rol: "ADMIN", desde: "2026-11-20T00:00:00Z" };

describe("membresiaDelPanel", () => {
  it("elige la más antigua, venga en el orden que venga", () => {
    for (const membresias of [[vieja, nueva], [nueva, vieja]]) {
      expect(membresiaDelPanel({ membresias }, ["OWNER", "ADMIN"])?.restaurantId).toBe(B);
    }
  });

  it("sin fecha, ordena por restaurantId", () => {
    const enA = { restaurantId: A, rol: "WAITER" };
    const enB = { restaurantId: B, rol: "WAITER" };
    expect(membresiaDelPanel({ membresias: [enB, enA] }, ["WAITER"])?.restaurantId).toBe(A);
    expect(membresiaDelPanel({ membresias: [enA, enB] }, ["WAITER"])?.restaurantId).toBe(A);
  });

  it("solo mira los roles pedidos y responde undefined si no hay sesión o ninguno coincide", () => {
    expect(membresiaDelPanel({ membresias: [vieja, nueva] }, ["ADMIN"])?.restaurantId).toBe(A);
    expect(membresiaDelPanel({ membresias: [vieja] }, ["KITCHEN"])).toBeUndefined();
    expect(membresiaDelPanel(null, ["OWNER"])).toBeUndefined();
  });

  it("ordenarMembresias no cambia la lista original y las sin fecha van al final", () => {
    const sinFecha = { restaurantId: A, rol: "CASHIER" };
    const lista = [sinFecha, nueva, vieja];
    expect(ordenarMembresias(lista)).toEqual([vieja, nueva, sinFecha]);
    expect(lista).toEqual([sinFecha, nueva, vieja]);
  });

  it("requerirPanel y sus copias usan el helper (no `.find` sobre las membresías)", () => {
    const archivos = [
      "src/features/auth/sesion.ts", "src/features/ia/verificar-yape/actions.ts", "src/features/cuadre-caja/acceso.ts",
      "src/features/pedidos/lineas-actions.ts", "src/features/ia/toqui-admin/actions.ts", "src/features/ia/toqui-mesero/actions.ts",
    ];
    for (const archivo of archivos) {
      const codigo = readFileSync(archivo, "utf8");
      expect(codigo, archivo).toMatch(/membresiaDelPanel\(/);
      expect(codigo, archivo).not.toMatch(/membresias\.find\(/);
    }
  });
});
