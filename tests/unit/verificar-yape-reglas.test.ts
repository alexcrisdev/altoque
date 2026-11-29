import { describe, expect, it } from "vitest";
import {
  ESQUEMA_LECTURA, INSTRUCCIONES, LECTURA_VACIA, compararCaptura, fechaAMs, fechaLima, leerRespuesta,
  operacionDeImagen, respuestaSimulada, type LecturaCaptura,
} from "../../src/features/ia/verificar-yape/reglas";

// US-166: comparación de la captura de Yape con la cuenta (sin IA).
const AHORA = Date.parse("2026-11-29T15:30:00-05:00"); // 29/11/2026 15:30 hora de Lima
const BUENA: LecturaCaptura = { monto: 30, fecha: "2026-11-29 15:10", numeroOperacion: "12345678", legible: true };
const comparar = (lectura: Partial<LecturaCaptura>, extra: { saldoCentimos?: number; operacionRepetida?: boolean } = {}) =>
  compararCaptura({ lectura: { ...BUENA, ...lectura }, saldoCentimos: 3000, operacionRepetida: false, ahora: AHORA, ...extra });

describe("compararCaptura", () => {
  it("monto exacto, hora reciente y operación nueva → Coincide", () => {
    expect(comparar({})).toEqual({ estado: "COINCIDE", texto: "Coincide" });
    expect(comparar({ monto: 30.5 }, { saldoCentimos: 3050 })).toMatchObject({ estado: "COINCIDE" });
    // 0.1 + 0.2 en decimales: se compara en céntimos.
    expect(comparar({ monto: 0.1 + 0.2 }, { saldoCentimos: 30 })).toMatchObject({ estado: "COINCIDE" });
  });

  it("monto distinto → Revisar con los dos montos", () => {
    expect(comparar({ monto: 25 })).toEqual({
      estado: "REVISAR",
      texto: "Revisar: el monto no coincide (captura S/ 25.00, cuenta S/ 30.00)",
      motivos: ["el monto no coincide (captura S/ 25.00, cuenta S/ 30.00)"],
    });
  });

  it("fecha vieja (más de 2 h, o de otro día) → Revisar", () => {
    expect(comparar({ fecha: "2026-11-29 13:29" }).texto).toBe("Revisar: el pago es de hace más de 2 horas");
    expect(comparar({ fecha: "2026-11-28 15:10" }).texto).toBe("Revisar: el pago es de hace más de 2 horas");
    expect(comparar({ fecha: "2026-11-29 13:30" })).toMatchObject({ estado: "COINCIDE" }); // justo 2 h
  });

  it("fecha en el futuro (más de 10 min) → Revisar", () => {
    expect(comparar({ fecha: "2026-11-29 15:39" })).toMatchObject({ estado: "COINCIDE" });
    expect(comparar({ fecha: "2026-11-29 16:00" }).texto).toBe("Revisar: la fecha del pago es posterior a la hora actual");
  });

  it("operación repetida → Revisar", () => {
    expect(comparar({}, { operacionRepetida: true }).texto).toBe("Revisar: n.º de operación ya usado");
  });

  it("junta varios motivos", () => {
    const v = comparar({ monto: 25, fecha: "2026-11-28 10:00" }, { operacionRepetida: true });
    expect(v.estado).toBe("REVISAR");
    expect(v.estado === "REVISAR" && v.motivos).toHaveLength(3);
  });

  it("datos null: si falta uno → Revisar diciendo cuál; si faltan todos o no es legible → No se pudo leer", () => {
    expect(comparar({ monto: null }).texto).toBe("Revisar: no se ve el monto");
    expect(comparar({ fecha: null }).texto).toBe("Revisar: no se ve la fecha y hora");
    expect(comparar({ numeroOperacion: null }).texto).toBe("Revisar: no se ve el n.º de operación");
    expect(comparar({ monto: null, fecha: null, numeroOperacion: null })).toEqual({ estado: "ILEGIBLE", texto: "No se pudo leer" });
    expect(comparar({ legible: false })).toEqual({ estado: "ILEGIBLE", texto: "No se pudo leer" });
    expect(compararCaptura({ lectura: LECTURA_VACIA, saldoCentimos: 3000, operacionRepetida: false, ahora: AHORA }).estado).toBe("ILEGIBLE");
  });
});

describe("leerRespuesta (lo que dijo Claude se valida campo por campo)", () => {
  it("acepta una respuesta correcta", () => {
    expect(leerRespuesta(JSON.stringify(BUENA))).toEqual(BUENA);
    expect(leerRespuesta(JSON.stringify({ ...BUENA, numeroOperacion: " 1234 5678 " })).numeroOperacion).toBe("12345678");
  });

  it("JSON roto o vacío → lectura vacía", () => {
    expect(leerRespuesta("no es json")).toEqual(LECTURA_VACIA);
    expect(leerRespuesta("null")).toEqual(LECTURA_VACIA);
    expect(leerRespuesta("Respuesta simulada de Toqui")).toEqual(LECTURA_VACIA);
  });

  it("descarta valores raros sin inventar", () => {
    const r = leerRespuesta(JSON.stringify({ monto: -5, fecha: "29/11/2026", numeroOperacion: "##", legible: "sí" }));
    expect(r).toEqual(LECTURA_VACIA);
    expect(leerRespuesta(JSON.stringify({ ...BUENA, monto: 1e9 })).monto).toBeNull();
    expect(leerRespuesta(JSON.stringify({ ...BUENA, fecha: "2026-02-31 10:00" })).fecha).toBeNull();
  });

  it("un celular o un correo en el n.º de operación se descarta (sin datos personales)", () => {
    expect(leerRespuesta(JSON.stringify({ ...BUENA, numeroOperacion: "987654321" })).numeroOperacion).toBeNull();
    expect(leerRespuesta(JSON.stringify({ ...BUENA, numeroOperacion: "ana@correo.pe" })).numeroOperacion).toBeNull();
  });
});

describe("fechas en hora de Lima", () => {
  it("fechaAMs y fechaLima van y vuelven", () => {
    expect(fechaAMs("2026-11-29 15:30")).toBe(AHORA);
    expect(fechaLima(AHORA)).toBe("2026-11-29 15:30");
    expect(fechaAMs("2026-11-29T15:30")).toBeNull();
  });
});

describe("modo simulado y esquema", () => {
  it("la respuesta simulada coincide con la cuenta y la misma imagen da el mismo n.º", () => {
    const texto = respuestaSimulada(3000, "iVBORw0KGgoAAAA", AHORA);
    expect(comparar(leerRespuesta(texto))).toMatchObject({ estado: "COINCIDE" });
    expect(operacionDeImagen("abc")).toBe(operacionDeImagen("abc"));
    expect(operacionDeImagen("abc")).not.toBe(operacionDeImagen("abd"));
    expect(operacionDeImagen("abc")).toMatch(/^\d{8}$/);
  });

  it("esquema con todos los campos requeridos y las instrucciones piden no devolver nombres ni teléfonos", () => {
    expect(ESQUEMA_LECTURA.required).toEqual(["monto", "fecha", "numeroOperacion", "legible"]);
    expect(ESQUEMA_LECTURA.additionalProperties).toBe(false);
    expect(INSTRUCCIONES).toContain("No devuelvas nombres ni teléfonos");
  });
});
