import { describe, expect, it } from "vitest";
import {
  MENSAJE_CONTADO, MENSAJE_FONDO, armarCuadre, calcularDiferencia, diaLima, esperadoEnCajon, etiquetaCuenta, leerEfectivoContado,
  leerFondoInicial, type DatosCuadre, type PagoDelDia,
} from "../../src/features/cuadre-caja/cuadre-logica";

// US-167: cuadre de caja del día (sin IA).
const AHORA = Date.parse("2026-11-29T20:00:00-05:00"); // 29/11 20:00 en Lima
const pago = (p: Partial<PagoDelDia>): PagoDelDia => ({
  method: "CASH", status: "CONFIRMED", amount: "10.00",
  confirmed_at: "2026-11-29T15:00:00-05:00", created_at: "2026-11-29T14:59:00-05:00", cuenta: "Mesa 3", ...p,
});
const datos = (d: Partial<DatosCuadre> = {}): DatosCuadre => ({ ahora: AHORA, pagos: [], cuentasAbiertas: [], excepciones: [], devoluciones: [], ...d });

describe("diaLima", () => {
  it("usa el día de Lima (UTC-5), también de noche", () => {
    expect(diaLima(AHORA)).toEqual({ dia: "2026-11-29", desdeUtc: "2026-11-29T05:00:00.000Z", hastaUtc: "2026-11-30T05:00:00.000Z" });
    expect(diaLima(Date.parse("2026-11-30T03:30:00Z")).dia).toBe("2026-11-29"); // 22:30 en Lima
    expect(diaLima(Date.parse("2026-11-30T05:00:00Z")).dia).toBe("2026-11-30"); // medianoche en Lima
  });
});

describe("armarCuadre: totales", () => {
  it("suma por método solo los pagos CONFIRMADOS del día de Lima", () => {
    const c = armarCuadre(datos({
      pagos: [
        pago({ amount: "12.50" }),
        pago({ amount: 7 }),
        pago({ method: "YAPE", amount: "30.00" }),
        pago({ method: "CARD", amount: "45.10" }),
        pago({ status: "PENDING", confirmed_at: null, amount: "99.00" }), // Yape por verificar: no suma
        pago({ amount: "50.00", confirmed_at: "2026-11-29T04:59:59Z" }), // 28/11 23:59 en Lima: ayer
        pago({ amount: "60.00", confirmed_at: "2026-11-30T05:00:00Z" }), // 30/11 00:00 en Lima: mañana
      ],
    }));
    expect(c).toMatchObject({ dia: "2026-11-29", efectivoCentimos: 1950, yapeCentimos: 3000, tarjetaCentimos: 4510 });
  });

  it("un pago creado ayer pero confirmado hoy cuenta hoy (lo que importa es cuándo se confirmó)", () => {
    const c = armarCuadre(datos({ pagos: [pago({ created_at: "2026-11-28T22:00:00-05:00", confirmed_at: "2026-11-29T08:00:00-05:00" })] }));
    expect(c.efectivoCentimos).toBe(1000);
  });

  it("día sin pagos: todo en cero y sin referencias", () => {
    expect(armarCuadre(datos())).toEqual({ dia: "2026-11-29", efectivoCentimos: 0, yapeCentimos: 0, tarjetaCentimos: 0, referencias: [] });
  });
});

describe("armarCuadre: qué revisar (sin datos personales)", () => {
  it("lista saldos, Yapes por verificar, excepciones, rechazados del día y devoluciones", () => {
    const c = armarCuadre(datos({
      pagos: [
        pago({ method: "CARD", status: "FAILED", confirmed_at: null, amount: "20.00", cuenta: "Mesa 2" }),
        pago({ method: "CARD", status: "FAILED", confirmed_at: null, created_at: "2026-11-28T12:00:00-05:00", cuenta: "Mesa 9" }), // ayer: no
      ],
      cuentasAbiertas: [
        { titulo: "Mesa 3", saldoCentimos: 1500, porVerificar: 0 },
        { titulo: "Para llevar N.º 5 · 29/11 – Ana Pérez", saldoCentimos: 2400, porVerificar: 1, pendienteCentimos: 2400 },
        { titulo: "Mesa 4", saldoCentimos: 0, porVerificar: 0 },
      ],
      excepciones: [{ cuenta: "Mesa 1", saldoCentimos: 500 }],
      devoluciones: [{ cuenta: "Para llevar N.º 2 · 29/11", montoCentimos: 1200 }],
    }));
    expect(c.referencias).toEqual([
      { tipo: "PAGO_RECHAZADO", cuenta: "Mesa 2", montoCentimos: 2000 },
      { tipo: "SALDO", cuenta: "Mesa 3", montoCentimos: 1500 },
      { tipo: "SALDO", cuenta: "Para llevar N.º 5 · 29/11", montoCentimos: 2400 },
      { tipo: "YAPE_POR_VERIFICAR", cuenta: "Para llevar N.º 5 · 29/11", montoCentimos: 2400 },
      { tipo: "EXCEPCION", cuenta: "Mesa 1", montoCentimos: 500 },
      { tipo: "DEVOLUCION", cuenta: "Para llevar N.º 2 · 29/11", montoCentimos: 1200 },
    ]);
    expect(JSON.stringify(c)).not.toContain("Ana");
  });

  it("etiquetaCuenta quita el nombre del cliente, correos y teléfonos", () => {
    expect(etiquetaCuenta("Para llevar N.º 5 · 29/11 – Ana Pérez")).toBe("Para llevar N.º 5 · 29/11");
    expect(etiquetaCuenta("Mesa 3")).toBe("Mesa 3");
    expect(etiquetaCuenta("Para llevar 987654321")).toBe("Para llevar [teléfono]");
  });
});

describe("efectivo contado y diferencia", () => {
  it.each([
    ["45", 4500], ["45.5", 4550], ["45,50", 4550], ["0", 0], [" 12.30 ", 1230],
  ])("«%s» → %i céntimos", (texto, centimos) => expect(leerEfectivoContado(texto)).toEqual({ ok: true, centimos }));

  it.each([[""], ["  "], [null], [undefined]])("%j → todavía sin contar", (valor) => {
    expect(leerEfectivoContado(valor)).toEqual({ ok: true, centimos: null });
  });

  it.each([["-5"], ["12.345"], ["abc"], ["1e3"], ["100000.01"], [12]])("%j → error", (valor) => {
    expect(leerEfectivoContado(valor)).toEqual({ ok: false, mensaje: MENSAJE_CONTADO });
  });

  it("cuadra, falta o sobra, con el monto", () => {
    expect(calcularDiferencia(5000, 5000)).toEqual({ estado: "CUADRA", montoCentimos: 0 });
    expect(calcularDiferencia(5000, 4250)).toEqual({ estado: "FALTA", montoCentimos: 750 });
    expect(calcularDiferencia(5000, 5100)).toEqual({ estado: "SOBRA", montoCentimos: 100 });
    expect(calcularDiferencia(5000, null)).toBeNull();
  });
});

describe("fondo inicial (sencillo con el que abre la caja)", () => {
  it("vacío vale 0; se valida igual que el contado, con su propio mensaje", () => {
    expect(leerFondoInicial("")).toEqual({ ok: true, centimos: 0 });
    expect(leerFondoInicial(null)).toEqual({ ok: true, centimos: 0 });
    expect(leerFondoInicial("100")).toEqual({ ok: true, centimos: 10000 });
    expect(leerFondoInicial("50,5")).toEqual({ ok: true, centimos: 5050 });
    for (const malo of ["-1", "1.234", "cien", "100000.01"]) expect(leerFondoInicial(malo)).toEqual({ ok: false, mensaje: MENSAJE_FONDO });
  });

  it("esperado en el cajón = fondo + efectivo del día", () => {
    expect(esperadoEnCajon(50000, 0)).toBe(50000);
    expect(esperadoEnCajon(50000, 10000)).toBe(60000);
  });

  it("sin fondo: abrir con S/ 100 y vender S/ 500 da «sobra S/ 100» (por eso existe el fondo)", () => {
    expect(calcularDiferencia(esperadoEnCajon(50000, 0), 60000)).toEqual({ estado: "SOBRA", montoCentimos: 10000 });
  });

  it("con fondo: cuadra, falta o sobra contra fondo + efectivo del día", () => {
    expect(calcularDiferencia(esperadoEnCajon(50000, 10000), 60000)).toEqual({ estado: "CUADRA", montoCentimos: 0 });
    expect(calcularDiferencia(esperadoEnCajon(50000, 10000), 59250)).toEqual({ estado: "FALTA", montoCentimos: 750 });
    expect(calcularDiferencia(esperadoEnCajon(50000, 10000), 60100)).toEqual({ estado: "SOBRA", montoCentimos: 100 });
  });
});
