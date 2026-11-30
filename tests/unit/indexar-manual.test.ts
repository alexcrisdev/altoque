import { describe, expect, it, vi } from "vitest";
import { embeber, ESPERA_REINTENTO_MS, POR_LOTE } from "../../scripts/indexar-manual.mjs";

// US-153: la función embeber a veces responde 546 (sin recursos). El script usa lotes de 2 y
// reintenta una vez tras 2 s. No llama a nadie: `pedir` y `esperar` son falsos.
const respuesta = (status: number, cuerpo: unknown = {}) => ({ status, ok: status >= 200 && status < 300, json: async () => cuerpo });
const URL_EMBEBER = "https://ejemplo.supabase.co/functions/v1/embeber";

describe("US-153 · indexar el manual", () => {
  it("manda lotes de 2 secciones", () => {
    expect(POR_LOTE).toBe(2);
  });

  it("si embeber responde 546, espera 2 s y reintenta una vez", async () => {
    const pedir = vi.fn()
      .mockResolvedValueOnce(respuesta(546))
      .mockResolvedValueOnce(respuesta(200, { vectores: [[0.1], [0.2]] }));
    const esperar = vi.fn().mockResolvedValue(undefined);
    expect(await embeber(URL_EMBEBER, "secreto", ["a", "b"], { pedir, esperar })).toEqual([[0.1], [0.2]]);
    expect(pedir).toHaveBeenCalledTimes(2);
    expect(esperar).toHaveBeenCalledWith(ESPERA_REINTENTO_MS);
    expect(ESPERA_REINTENTO_MS).toBe(2000);
    const [, opciones] = pedir.mock.calls[0];
    expect(opciones.headers["x-altoque-secreto"]).toBe("secreto");
    expect(JSON.parse(opciones.body)).toEqual({ textos: ["a", "b"] });
  });

  it("reintenta solo una vez: si vuelve a fallar, avisa el error", async () => {
    const pedir = vi.fn().mockResolvedValue(respuesta(546));
    const esperar = vi.fn().mockResolvedValue(undefined);
    await expect(embeber(URL_EMBEBER, "s", ["a"], { pedir, esperar })).rejects.toThrow("HTTP 546");
    expect(pedir).toHaveBeenCalledTimes(2);
  });

  it("otros errores no se reintentan y los vectores deben coincidir con los textos", async () => {
    const pedir = vi.fn().mockResolvedValue(respuesta(500));
    const esperar = vi.fn();
    await expect(embeber(URL_EMBEBER, "s", ["a"], { pedir, esperar })).rejects.toThrow("HTTP 500");
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(esperar).not.toHaveBeenCalled();
    const corto = vi.fn().mockResolvedValue(respuesta(200, { vectores: [[0.1]] }));
    await expect(embeber(URL_EMBEBER, "s", ["a", "b"], { pedir: corto, esperar })).rejects.toThrow("vectores inválidos");
  });
});
