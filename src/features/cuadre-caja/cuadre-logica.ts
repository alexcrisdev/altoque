// US-167: cuadre de caja del día (lógica pura: sin base, sin IA, sin red).
// Los números salen de aquí y de la base; Claude solo los explica.
import { quitarDatosPersonales } from "../ia/reglas";

const LIMA_MS = 5 * 60 * 60 * 1000; // Perú: UTC-5, sin horario de verano
const MAXIMO_CONTADO_CENTIMOS = 100_000_00; // S/ 100 000: evita errores de tipeo absurdos

export type MetodoCuadre = "CASH" | "YAPE" | "CARD";

/** Pago tal como sale de la consulta fija (amount en soles, fechas ISO). */
export type PagoDelDia = {
  method: MetodoCuadre;
  status: "PENDING" | "CONFIRMED" | "FAILED";
  amount: number | string;
  confirmed_at: string | null;
  created_at: string;
  cuenta: string; // «Mesa 3» o «Para llevar N.º 5» (sin nombres)
};

export type TipoReferencia = "SALDO" | "EXCEPCION" | "YAPE_POR_VERIFICAR" | "PAGO_RECHAZADO" | "DEVOLUCION";

/** Algo que la caja debería revisar. `cuenta` nunca lleva nombres, correos ni teléfonos. */
export type ReferenciaCuadre = { tipo: TipoReferencia; cuenta: string; montoCentimos: number };

export type CuadreDia = {
  dia: string; // "AAAA-MM-DD" en Lima
  efectivoCentimos: number; // efectivo ESPERADO en el cajón (pagos en efectivo confirmados hoy)
  yapeCentimos: number;
  tarjetaCentimos: number;
  referencias: ReferenciaCuadre[];
};

const aCentimos = (soles: number | string) => Math.round(Number(soles) * 100);

/** Día de hoy en Lima ("AAAA-MM-DD") y su rango en UTC [desde, hasta). */
export function diaLima(ahora: number) {
  const dia = new Date(ahora - LIMA_MS).toISOString().slice(0, 10);
  const desde = Date.parse(`${dia}T00:00:00-05:00`);
  return { dia, desdeUtc: new Date(desde).toISOString(), hastaUtc: new Date(desde + 24 * 60 * 60 * 1000).toISOString() };
}

const enDia = (iso: string | null, desde: string, hasta: string) => {
  if (!iso) return false;
  const t = Date.parse(iso);
  return t >= Date.parse(desde) && t < Date.parse(hasta);
};

/** «Para llevar N.º 5 · 29/11 – Ana Pérez» → «Para llevar N.º 5 · 29/11». Sin nombres, correos ni teléfonos. */
export function etiquetaCuenta(titulo: string): string {
  return quitarDatosPersonales(titulo.split(" – ")[0]).trim().slice(0, 60);
}

export type DatosCuadre = {
  ahora: number;
  pagos: PagoDelDia[];
  /** Cuentas abiertas de la caja (listarCuentasAbiertas). */
  cuentasAbiertas: { titulo: string; saldoCentimos: number; porVerificar: number; pendienteCentimos?: number }[];
  /** Cuentas cerradas hoy con excepción (saldo que quedó sin cobrar). */
  excepciones: { cuenta: string; saldoCentimos: number }[];
  /** Devoluciones hechas hoy (no se sabe si fueron en efectivo). */
  devoluciones: { cuenta: string; montoCentimos: number }[];
};

/**
 * Totales del día SOLO con pagos confirmados cuya confirmación cae en el día de Lima, y la lista
 * de cosas por revisar. Los pagos rechazados del día también se listan (no suman).
 */
export function armarCuadre(d: DatosCuadre): CuadreDia {
  const { dia, desdeUtc, hastaUtc } = diaLima(d.ahora);
  const total = { CASH: 0, YAPE: 0, CARD: 0 } satisfies Record<MetodoCuadre, number>;
  const referencias: ReferenciaCuadre[] = [];
  for (const p of d.pagos) {
    if (p.status === "CONFIRMED" && enDia(p.confirmed_at, desdeUtc, hastaUtc)) total[p.method] += aCentimos(p.amount);
    else if (p.status === "FAILED" && enDia(p.created_at, desdeUtc, hastaUtc)) {
      referencias.push({ tipo: "PAGO_RECHAZADO", cuenta: etiquetaCuenta(p.cuenta), montoCentimos: aCentimos(p.amount) });
    }
  }
  for (const c of d.cuentasAbiertas) {
    const cuenta = etiquetaCuenta(c.titulo);
    if (c.saldoCentimos > 0) referencias.push({ tipo: "SALDO", cuenta, montoCentimos: c.saldoCentimos });
    if (c.porVerificar > 0) referencias.push({ tipo: "YAPE_POR_VERIFICAR", cuenta, montoCentimos: c.pendienteCentimos ?? 0 });
  }
  for (const e of d.excepciones) referencias.push({ tipo: "EXCEPCION", cuenta: etiquetaCuenta(e.cuenta), montoCentimos: e.saldoCentimos });
  for (const r of d.devoluciones) referencias.push({ tipo: "DEVOLUCION", cuenta: etiquetaCuenta(r.cuenta), montoCentimos: r.montoCentimos });
  return { dia, efectivoCentimos: total.CASH, yapeCentimos: total.YAPE, tarjetaCentimos: total.CARD, referencias };
}

// ── Efectivo contado y diferencia ──────────────────────────────────────────────────────

export type EfectivoContado = { ok: true; centimos: number | null } | { ok: false; mensaje: string };
export const MENSAJE_CONTADO = "Escribe el efectivo contado en soles: un número de 0 o más, con hasta 2 decimales.";
export const MENSAJE_FONDO = "Escribe el fondo inicial (sencillo) en soles: un número de 0 o más, con hasta 2 decimales.";

/** "", null o undefined → vacío. "45", "45.5", "45,50", "0" → céntimos. Lo demás → error con `mensaje`. */
export function leerEfectivoContado(valor: unknown, mensaje = MENSAJE_CONTADO): EfectivoContado {
  if (valor === null || valor === undefined) return { ok: true, centimos: null };
  if (typeof valor !== "string") return { ok: false, mensaje };
  const texto = valor.trim().replace(",", ".");
  if (texto === "") return { ok: true, centimos: null };
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(texto)) return { ok: false, mensaje };
  const centimos = Math.round(Number(texto) * 100);
  return centimos > MAXIMO_CONTADO_CENTIMOS ? { ok: false, mensaje } : { ok: true, centimos };
}

/** Fondo inicial (sencillo con el que abre la caja): mismas reglas que el contado; vacío = 0. */
export function leerFondoInicial(valor: unknown): { ok: true; centimos: number } | { ok: false; mensaje: string } {
  const fondo = leerEfectivoContado(valor, MENSAJE_FONDO);
  return fondo.ok ? { ok: true, centimos: fondo.centimos ?? 0 } : fondo;
}

/** Lo que debería haber en el cajón: fondo inicial + efectivo confirmado del día. */
export const esperadoEnCajon = (efectivoDiaCentimos: number, fondoCentimos: number) => efectivoDiaCentimos + fondoCentimos;

export type Diferencia = { estado: "CUADRA" | "FALTA" | "SOBRA"; montoCentimos: number };

/** Contado − esperado en el cajón (fondo + efectivo del día). null si todavía no escriben el contado. */
export function calcularDiferencia(esperadoCentimos: number, contadoCentimos: number | null): Diferencia | null {
  if (contadoCentimos === null) return null;
  const dif = contadoCentimos - esperadoCentimos;
  if (dif === 0) return { estado: "CUADRA", montoCentimos: 0 };
  return { estado: dif < 0 ? "FALTA" : "SOBRA", montoCentimos: Math.abs(dif) };
}

export const soles = (centimos: number) => `S/ ${(centimos / 100).toFixed(2)}`;
