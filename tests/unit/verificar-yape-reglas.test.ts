import { describe, expect, it } from "vitest";
import {
  ESQUEMA_LECTURA, INSTRUCCIONES, LECTURA_VACIA, coincideDestinatario, compararCaptura, diaDeFecha, fechaLima, hoyLima,
  leerRespuesta, limpiarDestinatario, operacionDeImagen, respuestaSimulada, type DatosComparacion, type LecturaCaptura,
} from "../../src/features/ia/verificar-yape/reglas";

// US-166: comparación de la captura de Yape (sin IA).
const AHORA = Date.parse("2026-11-29T15:30:00-05:00"); // 29/11/2026 15:30 hora de Lima
const TITULAR = "Pollería El Buen Sabor SAC";
const BUENA: LecturaCaptura = {
  monto: 30, numeroOperacion: "12345678", destinatario: "Polleria El Buen Sabor", fecha: "2026-11-29 08:10", legible: true,
};
const comparar = (lectura: Partial<LecturaCaptura>, extra: Partial<DatosComparacion> = {}) => compararCaptura({
  lectura: { ...BUENA, ...lectura }, esperadoCentimos: 3000, etiquetaEsperado: "cuenta", titular: TITULAR,
  operacionRepetida: false, ahora: AHORA, ...extra,
});

describe("compararCaptura: tres estados", () => {
  it("monto exacto, fecha de hoy, destinatario del negocio y n.º nuevo → Coincide", () => {
    expect(comparar({})).toEqual({ estado: "COINCIDE", texto: "Coincide", motivos: [], avisoDestinatario: null });
    expect(comparar({ monto: 0.1 + 0.2 }, { esperadoCentimos: 30 }).estado).toBe("COINCIDE"); // se compara en céntimos
    expect(comparar({ fecha: "2026-11-29" }).estado).toBe("COINCIDE"); // sin hora también vale
  });

  it("ya no hay regla de 2 horas: cualquier hora de hoy vale", () => {
    expect(comparar({ fecha: "2026-11-29 00:05" }).estado).toBe("COINCIDE");
  });

  it("monto distinto → No coincide con los dos montos", () => {
    expect(comparar({ monto: 25 })).toMatchObject({
      estado: "NO_COINCIDE",
      texto: "No coincide: el monto no coincide (captura S/ 25.00, cuenta S/ 30.00)",
    });
    expect(comparar({ monto: 25 }, { etiquetaEsperado: "pago registrado" }).texto).toContain("pago registrado S/ 30.00");
  });

  it("fecha que no es de hoy → No coincide (también ayer a las 23:59)", () => {
    expect(comparar({ fecha: "2026-11-28 23:59" }).texto).toBe("No coincide: la fecha no es de hoy (captura 28/11/2026)");
    expect(comparar({ fecha: "2026-11-30" }).estado).toBe("NO_COINCIDE");
  });

  it("destinatario distinto → No coincide", () => {
    expect(comparar({ destinatario: "Maria Lopez" }).texto)
      .toBe("No coincide: el destinatario no coincide (captura «Maria Lopez», Yape del negocio «Pollería El Buen Sabor SAC»)");
    expect(comparar({ destinatario: null }).texto).toBe("No coincide: no se ve el destinatario");
  });

  it("sin titular guardado: no cambia el estado y muestra el destinatario para que la persona lo revise", () => {
    expect(comparar({ destinatario: "Juan P." }, { titular: null })).toEqual({
      estado: "COINCIDE", texto: "Coincide", motivos: [],
      avisoDestinatario: "Destinatario en la captura: «Juan P.». Verifica que sea el Yape del negocio.",
    });
    expect(comparar({ destinatario: null }, { titular: null }).avisoDestinatario).toMatch(/^No se ve el destinatario/);
  });

  it("n.º usado en otro pago → Posible duplicado (gana sobre No coincide y suma los otros motivos)", () => {
    expect(comparar({}, { operacionRepetida: true })).toMatchObject({
      estado: "POSIBLE_DUPLICADO", texto: "Posible duplicado: n.º de operación ya usado en otro pago del restaurante",
    });
    const v = comparar({ monto: 25 }, { operacionRepetida: true });
    expect(v.estado).toBe("POSIBLE_DUPLICADO");
    expect(v.texto).toContain(". Además: el monto no coincide");
    expect(v.motivos).toHaveLength(2);
  });

  it("imagen ya subida antes en otra captura (US-102) → Posible duplicado, aunque el n.º sea nuevo", () => {
    expect(comparar({}, { imagenRepetida: true })).toMatchObject({
      estado: "POSIBLE_DUPLICADO", texto: "Posible duplicado: esta imagen ya se subió antes en otra captura",
    });
    expect(comparar({}, { imagenRepetida: true, operacionRepetida: true }).motivos).toHaveLength(2);
  });

  it("modo admin: el n.º debe ser el registrado en el Yape que se verifica", () => {
    expect(comparar({}, { operacionRegistrada: "12345678" }).estado).toBe("COINCIDE");
    expect(comparar({}, { operacionRegistrada: "87654321" }).texto)
      .toBe("No coincide: el n.º de operación no es el registrado (captura 12345678, registrado 87654321)");
  });

  it("datos null: dice cuál falta; si falta todo o no es legible → No se pudo leer", () => {
    expect(comparar({ monto: null }).texto).toBe("No coincide: no se ve el monto");
    expect(comparar({ fecha: null }).texto).toBe("No coincide: no se ve la fecha");
    expect(comparar({ numeroOperacion: null }).texto).toBe("No coincide: no se ve el n.º de operación");
    expect(comparar({ ...LECTURA_VACIA, legible: true })).toMatchObject({ estado: "ILEGIBLE", texto: "No se pudo leer" });
    expect(comparar({ legible: false }).estado).toBe("ILEGIBLE");
  });
});

describe("coincideDestinatario", () => {
  it.each([
    ["Polleria El Buen Sabor", TITULAR],
    ["POLLERÍA EL BUEN SABOR S.A.C.", TITULAR],
    ["Juan P.", "Juan Pérez López"],
    ["Juan Perez L", "Juan Pérez López"],
    ["Pérez Juan", "Juan Pérez"],
  ])("«%s» es «%s»", (leido, titular) => expect(coincideDestinatario(leido, titular)).toBe(true));

  it.each([
    ["Maria Lopez", "Juan Pérez López"],
    ["Juan Pedro Pérez", "Juan Pérez"], // sobra una palabra
    ["J. P.", "Juan Pérez"], // muy poco para saberlo
    ["", "Juan Pérez"],
  ])("«%s» no es «%s»", (leido, titular) => expect(coincideDestinatario(leido, titular)).toBe(false));
});

describe("leerRespuesta (lo que dijo Claude se valida campo por campo)", () => {
  it("acepta una respuesta correcta", () => {
    expect(leerRespuesta(JSON.stringify(BUENA))).toEqual(BUENA);
    expect(leerRespuesta(JSON.stringify({ ...BUENA, numeroOperacion: " 1234 5678 " })).numeroOperacion).toBe("12345678");
  });

  it("JSON roto o vacío → lectura vacía", () => {
    expect(leerRespuesta("no es json")).toEqual(LECTURA_VACIA);
    expect(leerRespuesta("null")).toEqual(LECTURA_VACIA);
  });

  it("descarta valores raros sin inventar", () => {
    const r = leerRespuesta(JSON.stringify({ monto: -5, numeroOperacion: "##", destinatario: "123", fecha: "29/11/2026", legible: "sí" }));
    expect(r).toEqual(LECTURA_VACIA);
    expect(leerRespuesta(JSON.stringify({ ...BUENA, fecha: "2026-02-31" })).fecha).toBeNull();
    expect(leerRespuesta(JSON.stringify({ ...BUENA, fecha: "2026-11-29 25:00" })).fecha).toBeNull();
  });

  it("sin datos personales: celular o correo en el n.º se descarta y el destinatario queda sin números", () => {
    expect(leerRespuesta(JSON.stringify({ ...BUENA, numeroOperacion: "987654321" })).numeroOperacion).toBeNull();
    expect(limpiarDestinatario("Juan P. *** *** 123")).toBe("Juan P.");
    expect(limpiarDestinatario("Pollería 987 654 321 ana@correo.pe")).toBe("Pollería");
    expect(limpiarDestinatario("x".repeat(200))?.length).toBe(80);
  });
});

describe("fechas en hora de Lima", () => {
  it("hoyLima, fechaLima y diaDeFecha", () => {
    expect(hoyLima(AHORA)).toBe("2026-11-29");
    expect(hoyLima(Date.parse("2026-11-30T03:00:00Z"))).toBe("2026-11-29"); // 22:00 en Lima
    expect(fechaLima(AHORA)).toBe("2026-11-29 15:30");
    expect(diaDeFecha("2026-11-29 15:30")).toBe("2026-11-29");
    expect(diaDeFecha("2026-11-29T15:30")).toBeNull();
  });
});

describe("modo simulado y esquema", () => {
  it("la respuesta simulada coincide y la misma imagen da el mismo n.º", () => {
    expect(comparar(leerRespuesta(respuestaSimulada(3000, TITULAR, "iVBORw0KGgoAAAA", AHORA))).estado).toBe("COINCIDE");
    expect(comparar(leerRespuesta(respuestaSimulada(3000, null, "abc", AHORA)), { titular: null }).avisoDestinatario)
      .toContain("Negocio de prueba");
    expect(operacionDeImagen("abc")).toBe(operacionDeImagen("abc"));
    expect(operacionDeImagen("abc")).not.toBe(operacionDeImagen("abd"));
    expect(operacionDeImagen("abc")).toMatch(/^\d{8}$/);
  });

  it("esquema con monto, numeroOperacion, destinatario y fecha; instrucciones sin datos de quien paga", () => {
    expect(ESQUEMA_LECTURA.required).toEqual(["monto", "numeroOperacion", "destinatario", "fecha", "legible"]);
    expect(ESQUEMA_LECTURA.additionalProperties).toBe(false);
    expect(INSTRUCCIONES).toContain("No devuelvas nombres ni teléfonos de quien PAGA");
  });
});
