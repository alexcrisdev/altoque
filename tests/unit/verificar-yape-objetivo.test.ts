import { describe, expect, it } from "vitest";
import { datosVerificacion } from "../../src/features/ia/verificar-yape/objetivo";

// US-166: el componente reutilizable manda solo ids y la captura (nunca montos del navegador).
const CAPTURA = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/webp" });

describe("datosVerificacion", () => {
  it("caja (COBRO): tipo e id de la cuenta", () => {
    const d = datosVerificacion({ modo: "COBRO", cuenta: { tipo: "MESA", id: "c1" } }, CAPTURA);
    expect([...d.keys()].sort()).toEqual(["captura", "id", "modo", "tipo"]);
    expect(d.get("modo")).toBe("COBRO");
    expect(d.get("tipo")).toBe("MESA");
    expect(d.get("id")).toBe("c1");
    expect((d.get("captura") as Blob).type).toBe("image/webp");
  });

  it("captura del cliente (CAPTURA): solo el id de la captura; el monto lo saca la base", () => {
    const d = datosVerificacion({ modo: "CAPTURA", capturaId: "k1" }, CAPTURA);
    expect([...d.keys()].sort()).toEqual(["captura", "capturaId", "modo"]);
    expect(d.get("capturaId")).toBe("k1");
  });

  it("Cuentas del admin (PAGO): solo el id del Yape por verificar", () => {
    const d = datosVerificacion({ modo: "PAGO", pagoId: "p1" }, CAPTURA);
    expect([...d.keys()].sort()).toEqual(["captura", "modo", "pagoId"]);
    expect(d.get("pagoId")).toBe("p1");
  });
});
