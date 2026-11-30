import { describe, expect, it } from "vitest";
import { normalizarNumeroOperacion } from "../../src/features/pago-cierre/numero-operacion";
import { mensajeErrorPago } from "../../src/features/pago-cierre/pago-logica";

// US-166: misma regla que private.us166_numero_operacion en la base.
describe("normalizarNumeroOperacion", () => {
  it.each([
    ["12345678", "12345678"], ["1234 5678", "12345678"], ["1234-5678", "12345678"], [" 123456 ", "123456"], ["123456789012", "123456789012"],
  ])("«%s» → %s", (entrada, salida) => expect(normalizarNumeroOperacion(entrada)).toBe(salida));

  it.each([[""], ["  "], [null], [undefined]])("%j → null (no se manda)", (entrada) => expect(normalizarNumeroOperacion(entrada)).toBeNull());

  it.each([["12345"], ["1234567890123"], ["ABC12345"], ["1234.5678"], [12345678]])("%j → INVALIDO", (entrada) => {
    expect(normalizarNumeroOperacion(entrada)).toBe("INVALIDO");
  });

  it("13 o más dígitos nunca pasan (la base tampoco guarda números de tarjeta)", () => {
    expect(normalizarNumeroOperacion("4111111111111111")).toBe("INVALIDO");
  });

  it("el Yape a mano también muestra el mensaje de n.º repetido", () => {
    expect(mensajeErrorPago("OPERACION_DUPLICADA")).toBe("Ese n.º de operación ya se usó en otro pago de este restaurante. Revisa la captura");
  });
});
