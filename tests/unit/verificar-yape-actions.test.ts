import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// US-166: acción del verificador de Yape. Sin Claude real ni base: todo simulado.
vi.mock("server-only", () => ({}));

const { obtenerSesion, saldoDeCuenta, yapePendiente, titularDelYape, operacionYaUsada, reservarConsulta, anotarTokens, crear } = vi.hoisted(() => ({
  obtenerSesion: vi.fn(), saldoDeCuenta: vi.fn(), yapePendiente: vi.fn(), titularDelYape: vi.fn(), operacionYaUsada: vi.fn(),
  reservarConsulta: vi.fn(), anotarTokens: vi.fn(), crear: vi.fn(),
}));
vi.mock("../../src/features/auth/sesion", () => ({ obtenerSesion }));
vi.mock("../../src/features/ia/verificar-yape/datos", () => ({ saldoDeCuenta, yapePendiente, titularDelYape, operacionYaUsada }));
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

import { verificarCapturaYapeAction } from "../../src/features/ia/verificar-yape/actions";
import { INSTRUCCIONES, LECTURA_VACIA, fechaLima } from "../../src/features/ia/verificar-yape/reglas";

const RESTAURANTE = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTRO = "99999999-8888-4777-8666-555555555555";
const USUARIO = "11111111-2222-4333-8444-555555555555";
const CUENTA = "33333333-4444-4555-8666-777777777777";
const PAGO = "44444444-5555-4666-8777-888888888888";
const TITULAR = "Pollería Demo SAC";
const sesionCon = (rol: string, restaurantId = RESTAURANTE) => ({
  usuario: { id: USUARIO },
  membresias: [{ restaurantId, branchId: null, rol }],
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(64).fill(0)]);
function formulario({ tipo = "PARA_LLEVAR", id = CUENTA, archivo = new Blob([PNG], { type: "image/png" }) as Blob | null, modo = "" } = {}) {
  const f = new FormData();
  if (modo) f.set("modo", modo);
  if (modo === "PAGO") f.set("pagoId", id);
  f.set("tipo", tipo);
  f.set("id", id);
  if (archivo) f.set("captura", archivo);
  return f;
}

function respuestaClaude(texto: string) {
  return {
    id: "msg", type: "message", role: "assistant", model: "claude-haiku-5-5",
    content: [{ type: "text", text: texto, citations: null }], stop_reason: "end_turn", stop_sequence: null,
    usage: { input_tokens: 900, output_tokens: 40, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  };
}
const lecturaClaude = (extra: Record<string, unknown> = {}) => JSON.stringify({
  monto: 30, numeroOperacion: "12345678", destinatario: "Polleria Demo", fecha: fechaLima(Date.now()), legible: true, ...extra,
});

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-clave-falsa-de-prueba");
  vi.stubEnv("IA_SIMULADA", "");
  obtenerSesion.mockResolvedValue(sesionCon("CASHIER"));
  saldoDeCuenta.mockResolvedValue(3000);
  yapePendiente.mockResolvedValue({ montoCentimos: 3000, referencia: "12345678" });
  titularDelYape.mockResolvedValue(TITULAR);
  operacionYaUsada.mockResolvedValue(false);
  reservarConsulta.mockResolvedValue({ resultado: "OK", usoId: 1 });
  anotarTokens.mockResolvedValue(undefined);
  crear.mockResolvedValue(respuestaClaude(lecturaClaude()));
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  for (const f of [obtenerSesion, saldoDeCuenta, yapePendiente, titularDelYape, operacionYaUsada, reservarConsulta, anotarTokens, crear]) f.mockReset();
});

describe("verificarCapturaYapeAction: permisos y cuenta", () => {
  it.each([["OWNER"], ["ADMIN"], ["WAITER"], ["KITCHEN"]])("%s no es CAJA: rechaza sin llamar a Claude", async (rol) => {
    obtenerSesion.mockResolvedValue(sesionCon(rol));
    const r = await verificarCapturaYapeAction(formulario());
    expect(r).toMatchObject({ ok: false, codigo: "FORBIDDEN", lectura: LECTURA_VACIA });
    expect(saldoDeCuenta).not.toHaveBeenCalled();
    expect(crear).not.toHaveBeenCalled();
  });

  it("sin sesión: rechaza", async () => {
    obtenerSesion.mockResolvedValue(null);
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: false, codigo: "FORBIDDEN" });
  });

  it("usa el restaurante de la SESIÓN: una caja de otro restaurante no ve la cuenta", async () => {
    obtenerSesion.mockResolvedValue(sesionCon("CASHIER", OTRO));
    saldoDeCuenta.mockImplementation(async (restauranteId: string) => (restauranteId === RESTAURANTE ? 3000 : null));
    const r = await verificarCapturaYapeAction(formulario());
    expect(saldoDeCuenta).toHaveBeenCalledWith(OTRO, { tipo: "PARA_LLEVAR", id: CUENTA });
    expect(r).toMatchObject({ ok: false, codigo: "CUENTA" });
    expect(crear).not.toHaveBeenCalled();
  });

  it("la cuenta no es de ese restaurante (o ya cerró): rechaza sin llamar a Claude", async () => {
    saldoDeCuenta.mockResolvedValue(null);
    expect(await verificarCapturaYapeAction(formulario({ tipo: "MESA" }))).toMatchObject({ ok: false, codigo: "CUENTA" });
    expect(crear).not.toHaveBeenCalled();
  });

  it.each([
    ["tipo de cuenta inventado", { tipo: "DELIVERY" }],
    ["id que no es uuid", { id: "1 or 1=1" }],
  ])("datos de cuenta inválidos (%s): rechaza", async (_caso, datos) => {
    expect(await verificarCapturaYapeAction(formulario(datos))).toMatchObject({ ok: false, codigo: "CUENTA" });
    expect(saldoDeCuenta).not.toHaveBeenCalled();
  });

  it.each([
    ["sin archivo", null],
    ["gif", new Blob([PNG], { type: "image/gif" })],
    ["dice png pero no lo es", new Blob([new Uint8Array(80)], { type: "image/png" })],
    ["más de 4 MB", new Blob([PNG, new Uint8Array(4 * 1024 * 1024)], { type: "image/png" })],
  ])("imagen inválida (%s): rechaza sin llamar a Claude", async (_caso, archivo) => {
    expect(await verificarCapturaYapeAction(formulario({ archivo }))).toMatchObject({ ok: false, codigo: "IMAGEN" });
    expect(crear).not.toHaveBeenCalled();
  });
});

describe("verificarCapturaYapeAction: lectura y comparación", () => {
  it("manda la imagen con salida estructurada, esfuerzo low y 400 tokens, y devuelve Coincide", async () => {
    const r = await verificarCapturaYapeAction(formulario());
    expect(r).toMatchObject({ ok: true, veredicto: { estado: "COINCIDE", texto: "Coincide" }, simulada: false });
    const cuerpo = crear.mock.calls[0][0];
    expect(cuerpo.max_tokens).toBe(400);
    expect(cuerpo.output_config.effort).toBe("low");
    expect(cuerpo.thinking).toEqual({ type: "disabled" }); // pensar: false
    expect(cuerpo.output_config.format.type).toBe("json_schema");
    expect(cuerpo.system[0].text).toBe(INSTRUCCIONES);
    expect(cuerpo.messages[0].content[0]).toMatchObject({ type: "image", source: { media_type: "image/png" } });
    expect(reservarConsulta).toHaveBeenCalledWith({ restauranteId: RESTAURANTE, usuarioId: USUARIO, funcion: "verificar-yape" });
    expect(operacionYaUsada).toHaveBeenCalledWith(RESTAURANTE, "12345678", undefined);
  });

  it("monto y destinatario distintos → No coincide con motivos claros", async () => {
    crear.mockResolvedValue(respuestaClaude(lecturaClaude({ monto: 25, destinatario: "Otro Negocio" })));
    const r = await verificarCapturaYapeAction(formulario());
    expect(r).toMatchObject({
      ok: true,
      veredicto: {
        estado: "NO_COINCIDE",
        texto: "No coincide: el monto no coincide (captura S/ 25.00, cuenta S/ 30.00); "
          + "el destinatario no coincide (captura «Otro Negocio», Yape del negocio «Pollería Demo SAC»)",
      },
    });
  });

  it("n.º usado en otro pago → Posible duplicado", async () => {
    operacionYaUsada.mockResolvedValue(true);
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: true, veredicto: { estado: "POSIBLE_DUPLICADO" } });
  });

  it("sin titular guardado: muestra el destinatario para que la caja lo revise", async () => {
    titularDelYape.mockResolvedValue(null);
    const r = await verificarCapturaYapeAction(formulario());
    expect(r).toMatchObject({ ok: true, veredicto: { estado: "COINCIDE", avisoDestinatario: expect.stringContaining("«Polleria Demo»") } });
  });

  it("no legible → No se pudo leer", async () => {
    crear.mockResolvedValue(respuestaClaude(JSON.stringify({ monto: null, numeroOperacion: null, destinatario: null, fecha: null, legible: false })));
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: true, veredicto: { estado: "ILEGIBLE" } });
    expect(operacionYaUsada).not.toHaveBeenCalled();
  });

  it("modo simulado: lee una captura perfecta sin llamar a Claude", async () => {
    vi.stubEnv("IA_SIMULADA", "1");
    const r = await verificarCapturaYapeAction(formulario());
    expect(r).toMatchObject({ ok: true, simulada: true, veredicto: { estado: "COINCIDE" }, lectura: { monto: 30 } });
    expect(crear).not.toHaveBeenCalled();
  });
});

describe("verificarCapturaYapeAction: modo PAGO (Cuentas del admin)", () => {
  it.each([["OWNER"], ["ADMIN"]])("%s compara con el Yape «Por verificar» y excluye ese mismo pago del duplicado", async (rol) => {
    obtenerSesion.mockResolvedValue(sesionCon(rol));
    const r = await verificarCapturaYapeAction(formulario({ modo: "PAGO", id: PAGO }));
    expect(yapePendiente).toHaveBeenCalledWith(RESTAURANTE, PAGO);
    expect(operacionYaUsada).toHaveBeenCalledWith(RESTAURANTE, "12345678", PAGO);
    expect(r).toMatchObject({ ok: true, veredicto: { estado: "COINCIDE" } });
    expect(saldoDeCuenta).not.toHaveBeenCalled();
  });

  it("CAJA no usa el modo PAGO", async () => {
    expect(await verificarCapturaYapeAction(formulario({ modo: "PAGO", id: PAGO }))).toMatchObject({ ok: false, codigo: "FORBIDDEN" });
    expect(yapePendiente).not.toHaveBeenCalled();
  });

  it("pago que no es del restaurante o ya verificado → rechaza sin llamar a Claude", async () => {
    obtenerSesion.mockResolvedValue(sesionCon("ADMIN"));
    yapePendiente.mockResolvedValue(null);
    expect(await verificarCapturaYapeAction(formulario({ modo: "PAGO", id: PAGO }))).toMatchObject({ ok: false, codigo: "CUENTA" });
    expect(crear).not.toHaveBeenCalled();
  });

  it("modo inventado → rechaza", async () => {
    expect(await verificarCapturaYapeAction(formulario({ modo: "BORRAR" }))).toMatchObject({ ok: false, codigo: "CUENTA" });
  });
});

describe("verificarCapturaYapeAction: si la IA falla, campos vacíos sin romper", () => {
  it.each([
    ["error de la API", () => crear.mockRejectedValue(new Error("caída"))],
    ["límite de uso", () => reservarConsulta.mockResolvedValue({ resultado: "LIMITE_USUARIO", usoId: null })],
    ["la base del límite no responde", () => reservarConsulta.mockRejectedValue(new Error("sin base"))],
  ])("%s → SIN_IA con lectura vacía", async (_caso, preparar) => {
    preparar();
    const r = await verificarCapturaYapeAction(formulario());
    expect(r).toMatchObject({ ok: false, codigo: "SIN_IA", lectura: LECTURA_VACIA });
    expect(r.ok === false && r.mensaje).toMatch(/Escribe el monto y el n\.º de operación a mano/);
  });

  it("respuesta que no es JSON → No se pudo leer (sin inventar datos)", async () => {
    crear.mockResolvedValue(respuestaClaude("lo siento, no puedo"));
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: true, lectura: LECTURA_VACIA, veredicto: { estado: "ILEGIBLE" } });
  });

  it("si falla la consulta del saldo o del n.º repetido, no rompe", async () => {
    saldoDeCuenta.mockRejectedValue(new Error("base caída"));
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: false, codigo: "SIN_IA", lectura: LECTURA_VACIA });
    saldoDeCuenta.mockResolvedValue(3000);
    operacionYaUsada.mockRejectedValue(new Error("base caída"));
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: false, codigo: "SIN_IA", lectura: LECTURA_VACIA });
  });
});

describe("verificarCapturaYapeAction: la imagen no queda en logs ni en ai_usage", () => {
  const BASE64 = Buffer.from(PNG).toString("base64");
  const todoLoImpreso = (espias: ReturnType<typeof vi.spyOn>[]) =>
    espias.flatMap((e) => e.mock.calls.flat()).map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join("\n");

  it.each([
    ["respuesta correcta", () => {}],
    ["error de la API", () => crear.mockRejectedValue(new Error("caída"))],
    ["límite de uso", () => reservarConsulta.mockResolvedValue({ resultado: "LIMITE_RESTAURANTE", usoId: null })],
  ])("%s: console no recibe la imagen ni su base64, y ai_usage solo datos técnicos", async (_caso, preparar) => {
    vi.restoreAllMocks();
    const espias = (["info", "error", "warn", "log", "debug"] as const).map((n) => vi.spyOn(console, n).mockImplementation(() => {}));
    preparar();
    await verificarCapturaYapeAction(formulario());
    const impreso = todoLoImpreso(espias);
    expect(impreso).not.toContain(BASE64);
    expect(impreso).not.toContain(BASE64.slice(0, 12)); // ni un pedazo
    expect(impreso).not.toMatch(/data:image|"source"/);
    // ai_usage: restaurante, usuario y función al reservar; id y tokens al anotar. Nunca la imagen.
    for (const llamada of [...reservarConsulta.mock.calls, ...anotarTokens.mock.calls]) {
      expect(JSON.stringify(llamada)).not.toContain(BASE64.slice(0, 12));
    }
    expect(reservarConsulta.mock.calls[0]).toEqual([{ restauranteId: RESTAURANTE, usuarioId: USUARIO, funcion: "verificar-yape" }]);
  });
});
