// US-167: lo que Toqui recibe y el chequeo de «no inventa cifras» (lógica pura, sin IA).
import { quitarDatosPersonales } from "../ia/reglas";
import { esperadoEnCajon, soles, type CuadreDia, type Diferencia, type TipoReferencia } from "./cuadre-logica";

export const FUNCION_USO = "cuadre-caja";
export const MAX_TOKENS = 400;
export const MENSAJE_CIFRAS = "Toqui no pudo explicar el cuadre con seguridad. Revisa los números y la lista «Qué revisar».";

// Fijas (sin fecha ni montos): así se pueden cachear.
export const INSTRUCCIONES = `Eres Toqui, asistente de la caja de un restaurante en AlToque.
Explica en español simple, en 5 frases como máximo, el cuadre de caja del día que te paso.
Reglas:
- Usa SOLO los números de los datos y escríbelos igual que vienen (ej. "S/ 12.00"). No sumes, no restes ni calcules cifras nuevas.
- El efectivo esperado en el cajón ya incluye el fondo inicial (sencillo con el que abrió la caja) más el efectivo del día.
- Si hay diferencia de efectivo, di si falta o sobra y cuánto, y sugiere qué revisar primero.
- Nombra las cuentas solo por su referencia (ej. "Mesa 3", "Para llevar N.º 5 · 29/11") y di qué revisar en cada una (ej. "Revisa la cuenta de la Mesa 3").
- Si no hay efectivo contado, explica solo lo que hay que revisar.
- Si no hay nada que revisar y todo cuadra, dilo en una frase.
- Nunca menciones nombres, correos ni teléfonos de clientes.`;

const MOTIVO: Record<TipoReferencia, string> = {
  SALDO: "saldo pendiente por cobrar",
  YAPE_POR_VERIFICAR: "Yape por verificar (no suma hasta confirmarlo)",
  EXCEPCION: "cerrada hoy con excepción (quedó saldo sin cobrar)",
  PAGO_RECHAZADO: "pago rechazado hoy (no suma)",
  DEVOLUCION: "devolución hecha hoy (si fue en efectivo, salió del cajón)",
};

/** Solo totales y referencias de cuentas, ya calculados por la base. Sin datos personales. */
export function datosParaToqui(cuadre: CuadreDia, contadoCentimos: number | null, diferencia: Diferencia | null, fondoCentimos = 0) {
  const [anio, mes, dia] = cuadre.dia.split("-");
  return {
    fecha: `${dia}/${mes}/${anio}`,
    fondoInicial: soles(fondoCentimos),
    efectivoDelDia: soles(cuadre.efectivoCentimos),
    efectivoEsperadoEnCajon: soles(esperadoEnCajon(cuadre.efectivoCentimos, fondoCentimos)),
    efectivoContado: contadoCentimos === null ? null : soles(contadoCentimos),
    diferenciaEfectivo: diferencia === null ? null : {
      resultado: diferencia.estado === "CUADRA" ? "cuadra" : diferencia.estado === "FALTA" ? "falta dinero" : "sobra dinero",
      monto: soles(diferencia.montoCentimos),
    },
    yapeConfirmado: soles(cuadre.yapeCentimos),
    tarjetaConfirmada: soles(cuadre.tarjetaCentimos),
    cuentasPorRevisar: cuadre.referencias.length,
    porRevisar: cuadre.referencias.map((r) => ({ cuenta: r.cuenta, motivo: MOTIVO[r.tipo], monto: soles(r.montoCentimos) })),
  };
}

/** El texto que va a Claude: datos en JSON, sin correos ni teléfonos. */
export function mensajeParaToqui(datos: ReturnType<typeof datosParaToqui>): string {
  return quitarDatosPersonales(`Datos del cuadre (calculados por la base):\n${JSON.stringify(datos)}\n\nExplica el cuadre y qué revisar.`);
}

// ── «No inventa cifras» ────────────────────────────────────────────────────────────────

const NUMERO = /\d+(?:[.,]\d+)*/g;

/** "1,250.50" → 1250.5 · "12,50" → 12.5 · "12.00" → 12 · "1.250,50" → 1250.5. null si no se entiende. */
export function aNumero(texto: string): number | null {
  let t = texto;
  if (t.includes(",") && t.includes(".")) {
    t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (t.includes(",")) {
    t = /,\d{3}$/.test(t) && !/,\d{3},/.test(t) && t.split(",").length === 2 && t.split(",")[0].length <= 3 ? t.replace(",", "") : t.replace(",", ".");
  }
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Todos los números que aparecen en los datos enviados (montos, n.º de mesa o pedido, fecha, conteos). */
export function numerosPermitidos(datos: unknown): Set<number> {
  const permitidos = new Set<number>();
  for (const m of JSON.stringify(datos).match(NUMERO) ?? []) {
    const n = aNumero(m);
    if (n !== null) permitidos.add(n);
  }
  return permitidos;
}

/** Números del texto de Claude que NO están en los datos enviados (vacío = no inventó cifras). */
export function cifrasInventadas(texto: string, datos: unknown): string[] {
  const permitidos = numerosPermitidos(datos);
  return (texto.match(NUMERO) ?? []).filter((m) => {
    const n = aNumero(m);
    return n === null || !permitidos.has(n);
  });
}

/** Respuesta del modo simulado (CI y E2E): usa solo números de los datos. */
export function respuestaSimulada(datos: ReturnType<typeof datosParaToqui>): string {
  const primera = datos.porRevisar[0];
  const diferencia = datos.diferenciaEfectivo
    ? ` Resultado del efectivo: ${datos.diferenciaEfectivo.resultado} (${datos.diferenciaEfectivo.monto}).`
    : "";
  const revisar = primera ? ` Revisa la cuenta de ${primera.cuenta}: ${primera.motivo}.` : " No hay cuentas por revisar.";
  return `Respuesta simulada de Toqui: el efectivo esperado en el cajón es ${datos.efectivoEsperadoEnCajon} `
    + `(fondo ${datos.fondoInicial} + efectivo del día ${datos.efectivoDelDia}).${diferencia}${revisar}`;
}
