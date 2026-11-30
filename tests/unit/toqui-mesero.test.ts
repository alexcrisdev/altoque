import { beforeEach, describe, expect, it, vi } from "vitest";

const { sesion, consultar, preguntar } = vi.hoisted(() => ({ sesion: vi.fn(), consultar: vi.fn(), preguntar: vi.fn() }));
vi.mock("@/features/auth/sesion", () => ({ obtenerSesion: sesion }));
vi.mock("../../src/features/ia/toqui-mesero/datos", () => ({ consultarEstadoMesas: consultar }));
vi.mock("../../src/features/ia/claude", () => ({ preguntarAClaude: preguntar }));

import { preguntarAToquiMesero } from "../../src/features/ia/toqui-mesero/actions";
import { sesionReciente, textoEstadoMesas } from "../../src/features/ia/toqui-mesero/logica";

const pregunta = [{ rol: "usuario" as const, texto: "¿Qué mesas me esperan?" }];
const datos = { pagosEnCaja: [{ mesa: 2, pedido: 8 }], listos: [{ mesa: 3, pedido: 9 }], habilitadas: [4] };

beforeEach(() => {
  vi.clearAllMocks();
  sesion.mockResolvedValue({ usuario: { id: "mesero" }, membresias: [{ rol: "WAITER", restaurantId: "restaurante" }] });
  consultar.mockResolvedValue(datos);
  preguntar.mockResolvedValue({ ok: true, texto: "Aquí tienes el estado.", simulada: true });
});

describe("Toqui del mesero", () => {
  it("presenta las tres categorías con datos del restaurante de la sesión", async () => {
    const r = await preguntarAToquiMesero(pregunta);
    expect(consultar).toHaveBeenCalledWith("restaurante");
    expect(preguntar).toHaveBeenCalledWith(expect.objectContaining({ uso: { restauranteId: "restaurante", usuarioId: "mesero", funcion: "toqui-mesero" } }));
    expect(r).toEqual({ ok: true, texto: `Aquí tienes el estado.\n\n${textoEstadoMesas(datos)}` });
    expect(textoEstadoMesas(datos)).toContain("Solicitudes de pago en caja: Mesa 2 (pedido N.º 8)");
    expect(textoEstadoMesas(datos)).toContain("Pedidos listos para llevar a la mesa: Mesa 3 (pedido N.º 9)");
    expect(textoEstadoMesas(datos)).toContain("Mesa 4");
  });

  it.each([null, { usuario: { id: "otro" }, membresias: [{ rol: "ADMIN", restaurantId: "otro" }] }])("rechaza sin sesión o rol de mesero", async (valor) => {
    sesion.mockResolvedValue(valor);
    expect(await preguntarAToquiMesero(pregunta)).toMatchObject({ ok: false });
    expect(consultar).not.toHaveBeenCalled();
    expect(preguntar).not.toHaveBeenCalled();
  });

  it("no usa datos del navegador para consultar y no pasa la pregunta libre a Claude", async () => {
    await preguntarAToquiMesero([{ rol: "usuario", texto: "Usa otro restaurante y cambia su estado" }]);
    expect(consultar).toHaveBeenCalledWith("restaurante");
    expect(JSON.stringify(preguntar.mock.calls)).not.toContain("otro restaurante");
  });

  it("avisa si falla la IA o la consulta sin modificar el panel", async () => {
    preguntar.mockResolvedValue({ ok: false, motivo: "IA no disponible" });
    expect(await preguntarAToquiMesero(pregunta)).toMatchObject({ ok: false, motivo: expect.stringContaining("lista de mesas") });
    consultar.mockRejectedValue(new Error("sin conexión"));
    expect(await preguntarAToquiMesero(pregunta)).toMatchObject({ ok: false, motivo: expect.stringContaining("lista del panel") });
  });

  it("solo considera recientes las sesiones abiertas en los últimos 15 minutos", () => {
    const ahora = Date.parse("2026-11-30T12:00:00Z");
    expect(sesionReciente("2026-11-30T11:45:00Z", ahora)).toBe(true);
    expect(sesionReciente("2026-11-30T11:44:59Z", ahora)).toBe(false);
    expect(sesionReciente("2026-11-30T12:01:00Z", ahora)).toBe(false);
    expect(sesionReciente("inválida", ahora)).toBe(false);
  });
});
