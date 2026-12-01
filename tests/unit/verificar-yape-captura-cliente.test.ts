import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// US-166: verificar con IA la captura que subió el cliente (modo CAPTURA). Sin Claude real ni base.
vi.mock("server-only", () => ({}));
const { obtenerSesion, capturaCliente, bytesCapturaCliente, operacionYaUsada, titularDelYape, reservarConsulta, anotarTokens, crear } =
  vi.hoisted(() => ({
    obtenerSesion: vi.fn(), capturaCliente: vi.fn(), bytesCapturaCliente: vi.fn(), operacionYaUsada: vi.fn(),
    titularDelYape: vi.fn(), reservarConsulta: vi.fn(), anotarTokens: vi.fn(), crear: vi.fn(),
  }));
vi.mock("../../src/features/auth/sesion", () => ({ obtenerSesion }));
vi.mock("../../src/features/ia/verificar-yape/datos", () => ({
  capturaCliente, bytesCapturaCliente, operacionYaUsada, titularDelYape, saldoDeCuenta: vi.fn(), yapePendiente: vi.fn(),
}));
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

import { cargarCapturaClienteAction, verificarCapturaYapeAction } from "../../src/features/ia/verificar-yape/actions";
import { estadoCapturaCliente, tipoDeBytes, VIGENCIA_CAPTURA_MS } from "../../src/features/ia/verificar-yape/captura-cliente-logica";
import { fechaLima } from "../../src/features/ia/verificar-yape/reglas";

const RESTAURANTE = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTRO = "99999999-8888-4777-8666-555555555555";
const CAPTURA = "55555555-6666-4777-8888-999999999999";
const AHORA = Date.parse("2026-11-29T15:00:00-05:00");
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(64).fill(0)]);
const sesionCon = (rol: string) => ({ usuario: { id: "u1" }, membresias: [{ restaurantId: RESTAURANTE, branchId: null, rol }] });
const fila = (extra: Record<string, unknown> = {}) => ({
  id: CAPTURA, restaurant_id: RESTAURANTE, status: "PENDING", deleted_at: null, created_at: new Date(Date.now() - 60_000).toISOString(),
  storage_path: `${RESTAURANTE}/x.jpg`, expected_amount: "30.00", wallet: "YAPE", duplicate: false, ...extra,
});
function formulario() {
  const f = new FormData();
  f.set("modo", "CAPTURA");
  f.set("capturaId", CAPTURA);
  f.set("captura", new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(64).fill(0)])], { type: "image/png" }));
  return f;
}
const respuestaClaude = (texto: string) => ({
  id: "msg", type: "message", role: "assistant", model: "claude-haiku-5-5",
  content: [{ type: "text", text: texto, citations: null }], stop_reason: "end_turn", stop_sequence: null,
  usage: { input_tokens: 900, output_tokens: 40, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
});
const lectura = (extra: Record<string, unknown> = {}) => JSON.stringify({
  monto: 30, numeroOperacion: "12345678", destinatario: "Polleria Demo", fecha: fechaLima(Date.now()), legible: true, ...extra,
});

describe("estadoCapturaCliente (mismas reglas que firmarCaptura)", () => {
  const base = { restaurant_id: RESTAURANTE, status: "PENDING", deleted_at: null, created_at: new Date(AHORA - 60_000).toISOString() };
  it("pendiente, del restaurante y reciente → OK", () => expect(estadoCapturaCliente(base, RESTAURANTE, AHORA)).toBe("OK"));
  it("de otro restaurante → PROHIBIDA", () => expect(estadoCapturaCliente(base, OTRO, AHORA)).toBe("PROHIBIDA"));
  it.each([
    ["ya verificada", { status: "CONFIRMED" }],
    ["rechazada", { status: "NOT_RECEIVED" }],
    ["eliminada", { deleted_at: new Date(AHORA).toISOString() }],
    ["de hace 24 h o más", { created_at: new Date(AHORA - VIGENCIA_CAPTURA_MS).toISOString() }],
  ])("%s → NO_DISPONIBLE", (_caso, extra) => expect(estadoCapturaCliente({ ...base, ...extra }, RESTAURANTE, AHORA)).toBe("NO_DISPONIBLE"));
  it("no existe → NO_DISPONIBLE", () => expect(estadoCapturaCliente(null, RESTAURANTE, AHORA)).toBe("NO_DISPONIBLE"));
  it("tipoDeBytes reconoce JPEG, PNG y WebP por su contenido", () => {
    expect(tipoDeBytes(JPEG)).toBe("image/jpeg");
    expect(tipoDeBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe("image/png");
    expect(tipoDeBytes(new Uint8Array([...new TextEncoder().encode("RIFF"), 0, 0, 0, 0, ...new TextEncoder().encode("WEBP")]))).toBe("image/webp");
    expect(tipoDeBytes(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-clave-falsa-de-prueba");
  vi.stubEnv("IA_SIMULADA", "");
  obtenerSesion.mockResolvedValue(sesionCon("CASHIER"));
  capturaCliente.mockResolvedValue(fila());
  bytesCapturaCliente.mockResolvedValue(JPEG);
  operacionYaUsada.mockResolvedValue(false);
  titularDelYape.mockResolvedValue("Pollería Demo SAC");
  reservarConsulta.mockResolvedValue({ resultado: "OK", usoId: 1 });
  anotarTokens.mockResolvedValue(undefined);
  crear.mockResolvedValue(respuestaClaude(lectura()));
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  for (const f of [obtenerSesion, capturaCliente, bytesCapturaCliente, operacionYaUsada, titularDelYape, reservarConsulta, anotarTokens, crear]) f.mockReset();
});

describe("cargarCapturaClienteAction", () => {
  it.each([["CASHIER"], ["OWNER"], ["ADMIN"]])("%s recibe la captura en base64 (sin URL) para recortarla", async (rol) => {
    obtenerSesion.mockResolvedValue(sesionCon(rol));
    capturaCliente.mockResolvedValue(fila({ wallet: "PLIN" }));
    const r = await cargarCapturaClienteAction(CAPTURA);
    expect(r).toEqual({ ok: true, billetera: "Plin", imagen: { tipo: "image/jpeg", base64: Buffer.from(JPEG).toString("base64") } });
    expect(JSON.stringify(r)).not.toMatch(/https?:|storage_path|x\.jpg/);
    expect(crear).not.toHaveBeenCalled(); // abrir la captura no llama a Claude
  });

  it.each([["WAITER"], ["KITCHEN"]])("%s no puede", async (rol) => {
    obtenerSesion.mockResolvedValue(sesionCon(rol));
    expect(await cargarCapturaClienteAction(CAPTURA)).toMatchObject({ ok: false, codigo: "FORBIDDEN" });
    expect(capturaCliente).not.toHaveBeenCalled();
  });

  it("captura de otro restaurante → prohibido y no se descarga", async () => {
    capturaCliente.mockResolvedValue(fila({ restaurant_id: OTRO }));
    expect(await cargarCapturaClienteAction(CAPTURA)).toMatchObject({ ok: false, codigo: "FORBIDDEN" });
    expect(bytesCapturaCliente).not.toHaveBeenCalled();
  });

  it.each([
    ["ya verificada", { status: "CONFIRMED" }],
    ["eliminada", { deleted_at: new Date().toISOString() }],
    ["de más de 24 h", { created_at: new Date(Date.now() - VIGENCIA_CAPTURA_MS - 1000).toISOString() }],
  ])("%s → no disponible", async (_caso, extra) => {
    capturaCliente.mockResolvedValue(fila(extra));
    expect(await cargarCapturaClienteAction(CAPTURA)).toMatchObject({ ok: false, codigo: "NO_DISPONIBLE" });
    expect(bytesCapturaCliente).not.toHaveBeenCalled();
  });

  it("id inválido → no disponible sin consultar", async () => {
    expect(await cargarCapturaClienteAction("1 or 1=1")).toMatchObject({ ok: false, codigo: "NO_DISPONIBLE" });
    expect(capturaCliente).not.toHaveBeenCalled();
  });
});

describe("verificarCapturaYapeAction modo CAPTURA", () => {
  it("el monto esperado sale de la base (expected_amount), no del navegador", async () => {
    capturaCliente.mockResolvedValue(fila({ expected_amount: "45.50" }));
    const r = await verificarCapturaYapeAction(formulario());
    expect(r).toMatchObject({ ok: true, veredicto: { estado: "NO_COINCIDE" } });
    expect(r.ok && r.veredicto.texto).toContain("el monto no coincide (captura S/ 30.00, esperado S/ 45.50)");
  });

  it("coincide con lo esperado: solo propone; usa pensar: false", async () => {
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: true, veredicto: { estado: "COINCIDE" } });
    expect(crear.mock.calls[0][0].thinking).toEqual({ type: "disabled" });
  });

  it("imagen ya subida antes (duplicate de US-102) → Posible duplicado", async () => {
    capturaCliente.mockResolvedValue(fila({ duplicate: true }));
    const r = await verificarCapturaYapeAction(formulario());
    expect(r).toMatchObject({ ok: true, veredicto: { estado: "POSIBLE_DUPLICADO" } });
    expect(r.ok && r.veredicto.texto).toContain("esta imagen ya se subió antes en otra captura");
  });

  it("n.º de operación usado en otro pago → Posible duplicado", async () => {
    operacionYaUsada.mockResolvedValue(true);
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: true, veredicto: { estado: "POSIBLE_DUPLICADO" } });
  });

  it("captura de otro restaurante → prohibido y no se llama a Claude", async () => {
    capturaCliente.mockResolvedValue(fila({ restaurant_id: OTRO }));
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: false, codigo: "FORBIDDEN" });
    expect(crear).not.toHaveBeenCalled();
  });

  it("captura ya verificada → no disponible y no se llama a Claude", async () => {
    capturaCliente.mockResolvedValue(fila({ status: "CONFIRMED" }));
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: false, codigo: "CUENTA" });
    expect(crear).not.toHaveBeenCalled();
  });

  it("OWNER y ADMIN también pueden; WAITER no", async () => {
    obtenerSesion.mockResolvedValue(sesionCon("OWNER"));
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: true });
    obtenerSesion.mockResolvedValue(sesionCon("WAITER"));
    expect(await verificarCapturaYapeAction(formulario())).toMatchObject({ ok: false, codigo: "FORBIDDEN" });
  });

  it("la imagen no aparece en los registros", async () => {
    await verificarCapturaYapeAction(formulario());
    const impreso = JSON.stringify([...vi.mocked(console.info).mock.calls, ...vi.mocked(console.error).mock.calls]);
    expect(impreso).not.toContain("iVBORw0KGgo");
  });
});
