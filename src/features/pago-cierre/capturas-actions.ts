"use server";
import { revalidatePath } from "next/cache";
import { obtenerSesion } from "../auth/sesion";
import { registrarAccesoDenegado } from "../auth/registro-accesos";
import { esUuid } from "../mesero/solicitud-asistida";
import { resolverCuentaOnline } from "./pago-online";
import { parsearSoles } from "./pago-logica";
import { MAX_CAPTURA, motivoRechazoCaptura, type ResultadoCaptura } from "./capturas-logica";
import { validarImagenCaptura } from "./validar-imagen-captura";
import { guardarCaptura, firmarCaptura, listarCapturas, limpiarCapturas, titularBilletera, totalBilleteraHoy, verificarCaptura } from "./capturas";
import { programarAvisoPago } from "./aviso-n8n";
import { MENSAJE_NUMERO_INVALIDO, normalizarNumeroOperacion } from "./numero-operacion";

export async function subirCapturaAction(token: unknown, clavePedido: unknown, formulario: FormData) {
  try {
    if (typeof token !== "string" || (clavePedido !== null && typeof clavePedido !== "string")) throw new Error("Cuenta no válida.");
    const clave = formulario.get("clave"), wallet = formulario.get("wallet"), huella = formulario.get("huella");
    const monto = parsearSoles(formulario.get("monto"));
    const imagen = formulario.get("imagen");
    if (!esUuid(clave) || (wallet !== "YAPE" && wallet !== "PLIN") || typeof huella !== "string" || !/^[a-f0-9]{64}$/.test(huella)
      || monto === null || monto <= 0 || !(imagen instanceof File) || imagen.size === 0 || imagen.size > MAX_CAPTURA) {
      return { ok: false as const, mensaje: "Revisa el monto y elige una imagen válida de hasta 400 KB." };
    }
    const cuenta = await resolverCuentaOnline(token, clavePedido);
    if (!cuenta || !(await titularBilletera(cuenta.restauranteId))) return { ok: false as const, mensaje: "Esta cuenta no ofrece pago con captura." };
    const bytes = new Uint8Array(await imagen.arrayBuffer());
    const segura = await validarImagenCaptura(bytes, imagen.type);
    await guardarCaptura(cuenta, { clave, wallet, monto, huella, imagen: segura, tipo: "image/jpeg" });
    revalidatePath("/caja");
    return { ok: true as const, mensaje: "Captura enviada. Caja verificará el ingreso en su Yape/Plin; tu pago aún no está confirmado." };
  } catch (error) {
    return { ok: false as const, mensaje: error instanceof Error ? error.message : "No se pudo enviar la captura." };
  }
}
// US-106: solo caja ve y verifica capturas Yape/Plin (el mesero ya no consulta cobros).
async function accesoCapturas(restauranteId: string) {
  const sesion = await obtenerSesion();
  if (!esUuid(restauranteId) || !sesion?.membresias.some(m => m.restaurantId === restauranteId && m.rol === "CASHIER")) {
    if (sesion) await registrarAccesoDenegado(sesion.membresias.map((m) => m.rol));
    throw new Error("No tienes permiso para ver estas capturas.");
  }
}
export async function consultarCapturasAction(restauranteId: string) {
  await accesoCapturas(restauranteId);
  // Un fallo de limpieza no debe ocultar pagos por verificar.
  await limpiarCapturas(restauranteId).catch(() => console.error("US-102: limpieza pendiente"));
  return listarCapturas(restauranteId);
}
export async function fotoCapturaAction(restauranteId: string, id: string) {
  await accesoCapturas(restauranteId);
  if (!esUuid(id)) return null;
  return firmarCaptura(restauranteId, id);
}
export async function verificarCapturaAction(
  restauranteId: string, id: string, resultado: ResultadoCaptura, monto: unknown, motivo: unknown = null, numeroOperacion: unknown = null,
) {
  try {
    await accesoCapturas(restauranteId);
    if (!esUuid(id) || !["COMPLETE", "OTHER", "NOT_RECEIVED"].includes(resultado)) throw new Error("Datos no válidos.");
    const centimos = resultado === "OTHER" ? parsearSoles(monto) : null;
    if (resultado === "OTHER" && (centimos === null || centimos <= 0)) throw new Error("Escribe el monto recibido.");
    const rechazo = resultado === "NOT_RECEIVED" ? motivoRechazoCaptura(motivo) : null;
    if (resultado === "NOT_RECEIVED" && !rechazo) throw new Error("Escribe un motivo de rechazo de 5 a 120 caracteres.");
    // US-166: con «No llegó» no hace falta n.º.
    const numero = resultado === "NOT_RECEIVED" ? null : normalizarNumeroOperacion(numeroOperacion);
    if (numero === "INVALIDO") throw new Error(MENSAJE_NUMERO_INVALIDO);
    // RLS y el RPC vuelven a comprobar el restaurante real del comprobante.
    const disponibles = await listarCapturas(restauranteId);
    if (!disponibles.some(c => c.id === id)) throw new Error("La captura ya fue verificada o no pertenece a este restaurante.");
    const pago = await verificarCaptura(id, resultado, centimos, rechazo, numero);
    if (resultado !== "NOT_RECEIVED") programarAvisoPago(pago);
    revalidatePath("/caja", "layout");
    return { ok: true as const, mensaje: "Verificación registrada." };
  } catch (error) {
    return { ok: false as const, mensaje: error instanceof Error ? error.message : "No se pudo verificar." };
  }
}
export async function totalBilleteraAction(restauranteId: string) {
  await accesoCapturas(restauranteId);
  return totalBilleteraHoy(restauranteId);
}
