import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leerPlegado, seccionAbierta } from "../../src/components/toqui/plegado";

// US-152: en el admin, las guías y las preguntas sugeridas del chat de Toqui se pliegan.
describe("US-152 · plegado del chat de Toqui", () => {
  it("automático: desplegadas mientras no hay preguntas; plegadas desde la primera", () => {
    expect(seccionAbierta("guias", { enVisita: {}, eleccion: {}, hayPreguntas: false })).toBe(true);
    expect(seccionAbierta("sugerencias", { enVisita: {}, eleccion: {}, hayPreguntas: true })).toBe(false);
  });

  it("la elección guardada manda sobre lo automático", () => {
    expect(seccionAbierta("guias", { enVisita: {}, eleccion: { guias: true }, hayPreguntas: true })).toBe(true);
    expect(seccionAbierta("guias", { enVisita: {}, eleccion: { guias: false }, hayPreguntas: false })).toBe(false);
  });

  it("tocar una pregunta sugerida la pliega en esta visita aunque se haya elegido abierta", () => {
    expect(seccionAbierta("sugerencias", { enVisita: { sugerencias: false }, eleccion: { sugerencias: true }, hayPreguntas: true })).toBe(false);
  });

  it("lee la elección guardada sin romperse si falta o está dañada", () => {
    expect(leerPlegado(null)).toEqual({});
    expect(leerPlegado("")).toEqual({});
    expect(leerPlegado("{no es json")).toEqual({});
    expect(leerPlegado('"texto"')).toEqual({});
    expect(leerPlegado('{"guias":false,"sugerencias":"si","otra":1}')).toEqual({ guias: false });
  });

  it("es opcional: solo el admin lo activa (Toqui de otros roles se ve como siempre)", () => {
    expect(readFileSync("src/features/ia/toqui-admin/toqui-admin.tsx", "utf8")).toMatch(/plegable=\{\{ clave: "altoque:toqui-plegado:admin" \}\}/);
    const toqui = readFileSync("src/components/toqui/toqui.tsx", "utf8");
    expect(toqui).toMatch(/plegable\?: \{ clave: string \}/);
    expect(toqui).toMatch(/const abierta = \(seccion: SeccionPlegable\) => !plegable \|\|/); // sin plegable: siempre desplegadas
    // Accesible: botones con aria-expanded y aria-controls.
    expect(toqui.match(/aria-expanded=\{(guias|sugerencias)Abiertas\} aria-controls=\{id(Guias|Sugerencias)\}/g)).toHaveLength(2);
  });
});
