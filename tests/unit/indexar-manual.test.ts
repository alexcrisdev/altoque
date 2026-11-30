import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CARPETA_MANUAL, embeber, ESPERA_REINTENTO_MS, leerManual, MAX_CARACTERES, POR_LOTE, seccionesDelManual } from "../../scripts/indexar-manual.mjs";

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

// US-155: una sección de más de 1000 caracteres ya no se corta en silencio: el script falla y dice cuál.
describe("US-155 · límite de caracteres por sección del manual", () => {
  const seccion = (titulo: string, largo: number) => `## ${titulo}\n- ${"a".repeat(largo - titulo.length - 3)}\n`;

  it("acepta una sección de 1000 caracteres justos y la deja entera", () => {
    const [s] = seccionesDelManual(seccion("Justa", MAX_CARACTERES), "prueba.md") as { contenido: string }[];
    expect(MAX_CARACTERES).toBe(1000);
    expect(s.contenido).toHaveLength(1000);
  });

  it("falla si una pasa de 1000 y nombra el archivo, la sección y su largo", () => {
    expect(() => seccionesDelManual(seccion("Corta", 200) + seccion("Larga", 1001), "manual-admin.md"))
      .toThrow("En manual-admin.md, esta sección pasa de 1000 caracteres: «Larga» (1001). Pártela en secciones «##» más chicas.");
    expect(() => seccionesDelManual(seccion("Uno", 1200) + seccion("Dos", 1300)))
      .toThrow("estas secciones pasan de 1000 caracteres: «Uno» (1200), «Dos» (1300). Pártelas");
  });

  it("ninguna sección del manual real pasa el límite (se mide el texto crudo, sin cortar)", () => {
    for (const archivo of readdirSync(CARPETA_MANUAL).filter((a) => a.endsWith(".md"))) {
      const crudo = readFileSync(join(CARPETA_MANUAL, archivo), "utf8").replace(/\r\n?/g, "\n");
      for (const bloque of crudo.split(/^(?=## )/m).filter((b) => b.startsWith("## "))) {
        const [titulo, ...resto] = bloque.split("\n");
        const largo = `${titulo.slice(3).trim()}\n${resto.map((l) => l.trim()).filter(Boolean).join("\n")}`.length;
        expect(largo, `${archivo} · ${titulo}`).toBeLessThanOrEqual(MAX_CARACTERES);
      }
    }
    expect(() => leerManual()).not.toThrow();
  });

  it("«Personalizar el dashboard» y «Crear mi restaurante» son secciones propias y completas", () => {
    const secciones = leerManual() as { id: string; contenido: string }[];
    const de = (id: string) => secciones.find((s) => s.id === id)?.contenido ?? "";
    expect(de("manual:personalizar-el-dashboard")).toContain("«⚙ Personalizar»");
    expect(de("manual:personalizar-el-dashboard")).toContain("«Aplicar» o «Cancelar»");
    expect(de("manual:crear-mi-restaurante")).toContain("«Crea tu restaurante»");
    expect(de("manual:crear-mi-restaurante")).toContain("«⚙ Mi restaurante → Equipo»");
    expect(de("manual:dashboard-y-reportes")).not.toContain("Personalizar");
    expect(de("manual:equipo")).not.toContain("Crea tu restaurante");
  });
});
