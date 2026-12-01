import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// US-167: «Explicar con Toqui» y el chequeo de «no inventa cifras». Sin Claude real ni base.
vi.mock("server-only", () => ({}));
const { obtenerSesion, obtenerCuadreDia, reservarConsulta, anotarTokens, crear } = vi.hoisted(() => ({
  obtenerSesion: vi.fn(), obtenerCuadreDia: vi.fn(), reservarConsulta: vi.fn(), anotarTokens: vi.fn(), crear: vi.fn(),
}));
vi.mock("../../src/features/auth/sesion", () => ({ obtenerSesion }));
vi.mock("../../src/features/cuadre-caja/cuadre", () => ({ obtenerCuadreDia }));
vi.mock("../../src/features/ia/uso", () => ({ reservarConsulta, anotarTokens }));
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const real = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  class AnthropicFalso extends real.default {
    constructor(opciones: ConstructorParameters<typeof real.default>[0]) {
      super(opciones);
      Object.defineProperty(this, "messages", { value: { create: crear } });
    }
  }
  return { ...real, default: AnthropicFalso };
});

import { explicarCuadreAction } from "../../src/features/cuadre-caja/actions";
import type { CuadreDia } from "../../src/features/cuadre-caja/cuadre-logica";
import {
  INSTRUCCIONES, MENSAJE_CIFRAS, aNumero, cifrasInventadas, datosParaToqui, mensajeParaToqui, respuestaSimulada,
} from "../../src/features/cuadre-caja/toqui-logica";

const RESTAURANTE = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const sesionCon = (rol: string) => ({ usuario: { id: "u1" }, membresias: [{ restaurantId: RESTAURANTE, branchId: null, rol }] });
const CUADRE: CuadreDia = {
  dia: "2026-11-29", efectivoCentimos: 35000, yapeCentimos: 12050, tarjetaCentimos: 4500,
  referencias: [
    { tipo: "SALDO", cuenta: "Mesa 3", montoCentimos: 1500 },
    { tipo: "YAPE_POR_VERIFICAR", cuenta: "Para llevar N.º 5 · 29/11", montoCentimos: 2400 },
  ],
};
const DATOS = datosParaToqui(CUADRE, 34250, { estado: "FALTA", montoCentimos: 750 });

function respuestaClaude(texto: string) {
  return {
    id: "msg", type: "message", role: "assistant", model: "claude-haiku-5-5",
    content: [{ type: "text", text: texto, citations: null }], stop_reason: "end_turn", stop_sequence: null,
    usage: { input_tokens: 900, output_tokens: 120, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  };
}

describe("cifrasInventadas", () => {
  it("acepta los números de los datos en cualquier formato (S/ 7.50, 7,50, 350, Mesa 3, N.º 5, 29/11)", () => {
    const texto = "Falta dinero: S/ 7.50 (esperado S/ 350.00, contado 342,50). Revisa la cuenta de la Mesa 3 (S/ 15) "
      + "y el Yape de Para llevar N.º 5 del 29/11. Hay 2 cuentas por revisar.";
    expect(cifrasInventadas(texto, DATOS)).toEqual([]);
  });

  it("detecta cifras que no estaban: montos calculados por Claude, mesas o conteos inventados", () => {
    expect(cifrasInventadas("En total cobraste S/ 515.50.", DATOS)).toEqual(["515.50"]); // suma hecha por la IA
    expect(cifrasInventadas("Revisa la Mesa 7.", DATOS)).toEqual(["7"]);
    expect(cifrasInventadas("Hay 4 cuentas pendientes y un 10% de diferencia.", DATOS)).toEqual(["4", "10"]);
  });

  it("aNumero entiende comas, puntos y miles", () => {
    expect(aNumero("12,50")).toBe(12.5);
    expect(aNumero("12.00")).toBe(12);
    expect(aNumero("1,250.50")).toBe(1250.5);
    expect(aNumero("1.250,50")).toBe(1250.5);
    expect(aNumero("1,250")).toBe(1250);
  });
});

describe("datos para Toqui (sin datos personales)", () => {
  it("solo totales y referencias de cuentas, ya en soles", () => {
    expect(DATOS).toMatchObject({
      fecha: "29/11/2026", fondoInicial: "S/ 0.00", efectivoDelDia: "S/ 350.00", efectivoEsperadoEnCajon: "S/ 350.00",
      efectivoContado: "S/ 342.50",
      diferenciaEfectivo: { resultado: "falta dinero", monto: "S/ 7.50" }, cuentasPorRevisar: 2,
    });
    expect(DATOS.porRevisar[0]).toEqual({ cuenta: "Mesa 3", motivo: "saldo pendiente por cobrar", monto: "S/ 15.00" });
  });

  it("con fondo inicial: va en los datos y el chequeo de cifras acepta el fondo y el esperado en el cajón", () => {
    const d = datosParaToqui(CUADRE, 44250, { estado: "FALTA", montoCentimos: 750 }, 10000);
    expect(d).toMatchObject({ fondoInicial: "S/ 100.00", efectivoDelDia: "S/ 350.00", efectivoEsperadoEnCajon: "S/ 450.00" });
    expect(cifrasInventadas("Con el fondo de S/ 100.00 se esperaban S/ 450.00 y se contaron S/ 442.50: faltan S/ 7.50.", d)).toEqual([]);
    expect(cifrasInventadas("Se esperaban S/ 460.00.", d)).toEqual(["460.00"]);
  });

  it("sin efectivo contado no hay diferencia, pero sí qué revisar", () => {
    const d = datosParaToqui(CUADRE, null, null);
    expect(d.efectivoContado).toBeNull();
    expect(d.diferenciaEfectivo).toBeNull();
    expect(d.porRevisar).toHaveLength(2);
  });

  it("el mensaje a Claude no lleva correos ni teléfonos aunque se colaran en una referencia", () => {
    const sucio = datosParaToqui({ ...CUADRE, referencias: [{ tipo: "SALDO", cuenta: "Mesa 3 ana@correo.pe 987654321", montoCentimos: 100 }] }, null, null);
    const mensaje = mensajeParaToqui(sucio);
    expect(mensaje).not.toContain("ana@correo.pe");
    expect(mensaje).not.toContain("987654321");
  });

  it("instrucciones: no inventar ni calcular cifras y nombrar cuentas por referencia", () => {
    expect(INSTRUCCIONES).toContain("No sumes, no restes ni calcules cifras nuevas");
    expect(INSTRUCCIONES).toContain("Revisa la cuenta de la Mesa 3");
    expect(cifrasInventadas(respuestaSimulada(DATOS), DATOS)).toEqual([]); // el modo simulado también pasa el chequeo
  });
});

describe("explicarCuadreAction", () => {
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-clave-falsa-de-prueba");
    vi.stubEnv("IA_SIMULADA", "");
    obtenerSesion.mockResolvedValue(sesionCon("CASHIER"));
    obtenerCuadreDia.mockResolvedValue(CUADRE);
    reservarConsulta.mockResolvedValue({ resultado: "OK", usoId: 1 });
    anotarTokens.mockResolvedValue(undefined);
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const f of [obtenerSesion, obtenerCuadreDia, reservarConsulta, anotarTokens, crear]) f.mockReset();
  });

  it.each([["CASHIER"], ["ADMIN"], ["OWNER"]])("%s recibe la explicación con esfuerzo low y 400 tokens", async (rol) => {
    obtenerSesion.mockResolvedValue(sesionCon(rol));
    crear.mockResolvedValue(respuestaClaude("Falta S/ 7.50. Revisa la cuenta de la Mesa 3."));
    expect(await explicarCuadreAction("342.50")).toEqual({
      ok: true, texto: "Falta S/ 7.50. Revisa la cuenta de la Mesa 3.", verificada: true, simulada: false,
    });
    const cuerpo = crear.mock.calls[0][0];
    expect(cuerpo.max_tokens).toBe(400);
    expect(cuerpo.output_config).toEqual({ effort: "low" });
    expect(cuerpo.thinking).toEqual({ type: "disabled" }); // pensar: false
    expect(reservarConsulta).toHaveBeenCalledWith({ restauranteId: RESTAURANTE, usuarioId: "u1", funcion: "cuadre-caja" });
  });

  it.each([["WAITER"], ["KITCHEN"]])("%s no puede y no se llama a Claude", async (rol) => {
    obtenerSesion.mockResolvedValue(sesionCon(rol));
    expect(await explicarCuadreAction("")).toMatchObject({ ok: false });
    expect(crear).not.toHaveBeenCalled();
  });

  it("si Claude inventa una cifra, se muestra el mensaje genérico (y en el log solo la cantidad)", async () => {
    crear.mockResolvedValue(respuestaClaude("Hoy vendiste S/ 515.50 en total; falta S/ 7.50."));
    expect(await explicarCuadreAction("342.50")).toEqual({ ok: true, texto: MENSAJE_CIFRAS, verificada: false, simulada: false });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("515");
  });

  it("si la IA falla, devuelve el aviso (el cuadre con números se ve igual en la pantalla)", async () => {
    crear.mockRejectedValue(new Error("caída"));
    expect(await explicarCuadreAction("")).toEqual({ ok: false, mensaje: "IA no disponible por ahora" });
  });

  it("efectivo contado inválido: no llama a Claude", async () => {
    expect(await explicarCuadreAction("-3")).toMatchObject({ ok: false });
    expect(crear).not.toHaveBeenCalled();
  });

  it("modo simulado: responde sin Claude y pasa el chequeo de cifras", async () => {
    vi.stubEnv("IA_SIMULADA", "1");
    const r = await explicarCuadreAction("342.50");
    expect(r).toMatchObject({ ok: true, verificada: true, simulada: true });
    expect(r.ok && r.texto).toContain("Revisa la cuenta de Mesa 3");
    expect(crear).not.toHaveBeenCalled();
  });

  it("a Claude solo van totales y referencias: ni el id del restaurante ni nombres", async () => {
    crear.mockResolvedValue(respuestaClaude("Todo cuadra."));
    await explicarCuadreAction("350");
    const enviado = JSON.stringify(crear.mock.calls[0][0].messages);
    expect(enviado).toContain("Mesa 3");
    expect(enviado).not.toContain(RESTAURANTE);
  });
});
