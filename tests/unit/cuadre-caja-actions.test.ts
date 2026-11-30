import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// US-167: acción del cuadre. Sin base: todo simulado.
vi.mock("server-only", () => ({}));
const { obtenerSesion, obtenerCuadreDia } = vi.hoisted(() => ({ obtenerSesion: vi.fn(), obtenerCuadreDia: vi.fn() }));
vi.mock("../../src/features/auth/sesion", () => ({ obtenerSesion }));
vi.mock("../../src/features/cuadre-caja/cuadre", () => ({ obtenerCuadreDia }));
// Este archivo prueba el cálculo, no la IA: la puerta a Claude se simula (nunca se llama).
vi.mock("../../src/features/ia/claude", () => ({ preguntarAClaude: vi.fn() }));

import { calcularCuadreAction } from "../../src/features/cuadre-caja/actions";
import { MENSAJE_CONTADO, MENSAJE_FONDO } from "../../src/features/cuadre-caja/cuadre-logica";

const RESTAURANTE = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const sesionCon = (rol: string) => ({ usuario: { id: "u1" }, membresias: [{ restaurantId: RESTAURANTE, branchId: null, rol }] });
const CUADRE = { dia: "2026-11-29", efectivoCentimos: 5000, yapeCentimos: 3000, tarjetaCentimos: 0, referencias: [] };

beforeEach(() => {
  obtenerSesion.mockResolvedValue(sesionCon("CASHIER"));
  obtenerCuadreDia.mockResolvedValue(CUADRE);
});
afterEach(() => { obtenerSesion.mockReset(); obtenerCuadreDia.mockReset(); });

describe("calcularCuadreAction: roles", () => {
  it.each([["CASHIER"], ["ADMIN"], ["OWNER"]])("%s ve el cuadre de SU restaurante", async (rol) => {
    obtenerSesion.mockResolvedValue(sesionCon(rol));
    expect(await calcularCuadreAction("")).toEqual({ ok: true, cuadre: CUADRE, fondoCentimos: 0, esperadoCajonCentimos: 5000, diferencia: null });
    expect(obtenerCuadreDia).toHaveBeenCalledWith(RESTAURANTE);
  });

  it.each([["WAITER"], ["KITCHEN"]])("%s no puede", async (rol) => {
    obtenerSesion.mockResolvedValue(sesionCon(rol));
    expect(await calcularCuadreAction("10")).toEqual({ ok: false, mensaje: "No tienes permiso para ver el cuadre de caja." });
    expect(obtenerCuadreDia).not.toHaveBeenCalled();
  });

  it("sin sesión no puede", async () => {
    obtenerSesion.mockResolvedValue(null);
    expect(await calcularCuadreAction("10")).toMatchObject({ ok: false });
  });
});

describe("calcularCuadreAction: efectivo contado validado en el servidor", () => {
  it.each([
    ["50", "CUADRA", 0], ["42.50", "FALTA", 750], ["51,00", "SOBRA", 100],
  ])("«%s» → %s %i", async (contado, estado, montoCentimos) => {
    expect(await calcularCuadreAction(contado)).toMatchObject({ ok: true, diferencia: { estado, montoCentimos } });
  });

  it.each([["-1"], ["10.555"], ["diez"], [{ monto: 10 }]])("%j → error sin consultar la base", async (contado) => {
    expect(await calcularCuadreAction(contado)).toEqual({ ok: false, mensaje: MENSAJE_CONTADO });
    expect(obtenerCuadreDia).not.toHaveBeenCalled();
  });

  it("si la base falla, un mensaje claro (sin detalles internos)", async () => {
    obtenerCuadreDia.mockRejectedValue(new Error("detalle interno"));
    expect(await calcularCuadreAction("10")).toEqual({ ok: false, mensaje: "No se pudo calcular el cuadre del día. Intenta de nuevo." });
  });
});

describe("calcularCuadreAction: fondo inicial", () => {
  it("sin fondo: el esperado en el cajón es solo el efectivo del día", async () => {
    expect(await calcularCuadreAction("50", "")).toMatchObject({ ok: true, fondoCentimos: 0, esperadoCajonCentimos: 5000, diferencia: { estado: "CUADRA" } });
  });

  it.each([
    ["150", "CUADRA", 0], ["149", "FALTA", 100], ["152.50", "SOBRA", 250],
  ])("fondo S/ 100 + efectivo S/ 50, contado «%s» → %s %i", async (contado, estado, montoCentimos) => {
    expect(await calcularCuadreAction(contado, "100")).toMatchObject({
      ok: true, fondoCentimos: 10000, esperadoCajonCentimos: 15000, diferencia: { estado, montoCentimos },
    });
  });

  it.each([["-10"], ["10.999"], ["mucho"], [{ fondo: 1 }]])("fondo %j inválido → error sin consultar la base", async (fondo) => {
    expect(await calcularCuadreAction("50", fondo)).toEqual({ ok: false, mensaje: MENSAJE_FONDO });
    expect(obtenerCuadreDia).not.toHaveBeenCalled();
  });
});
