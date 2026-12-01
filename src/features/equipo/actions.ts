"use server";

import { headers } from "next/headers";
import { refresh } from "next/cache";
import { requerirPanel } from "@/features/auth/sesion";
// Import relativo: así las pruebas unitarias (Vitest) lo resuelven sin alias.
import { armarEnlace, origenApp, textoVigencia, type TipoEnlace } from "../auth/enlaces-logica";
import {
  agregarMiembro, borrarCuentaRecienCreada, buscarCuentaPorCorreo, cambiarEstado, cambiarRol,
  generarEnlaceAuth, listarEquipo, registrarEnlace,
} from "./equipo";
import {
  esRol, esRolInvitable, mensajeError, NOMBRE_ROL, permisosSobre, validarInvitacion, validarMotivo,
  type ErroresInvitacion,
} from "./logica";

// US-169: acciones de la sección «Equipo». Solo OWNER y ADMIN (requerirPanel("admin")) y
// siempre sobre el restaurante de la sesión: nunca se recibe el restaurante del navegador.
// La base vuelve a validar cada cambio (funciones equipo_*), así que un error aquí no basta
// para saltarse las reglas.

export type EstadoEquipo = {
  tipo: "inicial" | "ok" | "error";
  mensaje: string;
  errores?: ErroresInvitacion;
  // Lo que escribió el dueño, para no borrárselo si algo falla.
  valores?: { nombre: string; correo: string; rol: string };
  // El enlace recién generado: viaja una sola vez en la respuesta de la acción, para copiarlo.
  // No se guarda en la base, ni en logs, ni en la URL.
  enlace?: string;
  vigencia?: string;
  // Cambia en cada respuesta para que la pantalla sepa que es un resultado nuevo.
  marca?: number;
};

const ENLACE_NO_PERMITIDO = "No se puede generar un enlace para esta cuenta: solo para personal que trabaja únicamente en tu restaurante.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const error = (mensaje: string, errores?: ErroresInvitacion, valores?: EstadoEquipo["valores"]): EstadoEquipo => ({ tipo: "error", mensaje, errores, valores, marca: Date.now() });
const ok = (mensaje: string, enlace?: { tokenHash: string; tipo: TipoEnlace; origen: string }): EstadoEquipo => ({
  tipo: "ok",
  mensaje,
  marca: Date.now(),
  ...(enlace ? { enlace: armarEnlace(enlace.origen, enlace.tokenHash, enlace.tipo), vigencia: textoVigencia() } : {}),
});

async function origenDeLaPeticion(): Promise<string> {
  const h = await headers();
  return origenApp(h.get("x-forwarded-host") ?? h.get("host"), h.get("x-forwarded-proto"), process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000");
}

export async function invitarAction(_anterior: EstadoEquipo, formData: FormData): Promise<EstadoEquipo> {
  const { restauranteId, usuario } = await requerirPanel("admin");
  const valores = { nombre: String(formData.get("nombre") ?? "").slice(0, 200), correo: String(formData.get("correo") ?? "").slice(0, 300), rol: String(formData.get("rol") ?? "") };
  const validacion = validarInvitacion(valores);
  if (!validacion.ok) return error("Revisa los datos marcados.", validacion.errores, valores);
  const { nombre, correo, rol } = validacion.valor;

  const existente = await buscarCuentaPorCorreo(correo);
  if (existente === usuario.id) return error(mensajeError("SELF_FORBIDDEN"), undefined, valores);
  // Una cuenta que ya existe NO se agrega sin que esa persona acepte: con «Restablecer acceso»
  // quien invita podría quedarse con ella. No se dice a qué restaurante pertenece.
  if (existente) return error(mensajeError("ACCOUNT_EXISTS"), undefined, valores);

  // Cuenta nueva: se crea con un enlace de invitación y se agrega al equipo.
  const enlace = await generarEnlaceAuth("invite", correo, nombre);
  if (!enlace.ok) return error("No se pudo crear la invitación. Inténtalo otra vez.", undefined, valores);
  const r = await agregarMiembro(restauranteId, enlace.userId, nombre, rol, true);
  if (!r.ok) {
    await borrarCuentaRecienCreada(enlace.userId);
    return error(mensajeError(r.codigo), undefined, valores);
  }
  refresh();
  return ok(`Invitación lista para ${nombre} (${NOMBRE_ROL[rol]}).`, { tokenHash: enlace.tokenHash, tipo: "invite", origen: await origenDeLaPeticion() });
}

// «Generar nuevo enlace» (invitado que aún no entra) o «Restablecer acceso» (ya entraba).
export async function generarEnlaceAction(_anterior: EstadoEquipo, formData: FormData): Promise<EstadoEquipo> {
  const { restauranteId, usuario, roles } = await requerirPanel("admin");
  const userId = String(formData.get("userId") ?? "");
  if (!UUID.test(userId)) return error(mensajeError("NOT_MEMBER"));

  const equipo = await listarEquipo(restauranteId);
  const miembro = equipo.find((m) => m.userId === userId);
  if (!miembro?.correo) return error(mensajeError("NOT_MEMBER"));
  const permisos = permisosSobre({ userId: usuario.id, roles }, miembro, equipo);
  if (!(miembro.pendiente ? permisos.nuevoEnlace : permisos.restablecer)) return error(mensajeError("FORBIDDEN"));

  // Primero la base autoriza y deja el historial; si dice que no, no se genera ningún enlace.
  // La base rechaza (FORBIDDEN) si la cuenta también está en otro restaurante o es dueña de alguno.
  const registro = await registrarEnlace(restauranteId, userId, miembro.pendiente ? "INVITE" : "RESET_ACCESS");
  if (!registro.ok) return error(registro.codigo.includes("FORBIDDEN") && !registro.codigo.includes("SELF_FORBIDDEN")
    ? ENLACE_NO_PERMITIDO : mensajeError(registro.codigo));

  // Invitado: invitación otra vez. Si ya abrió un enlace (correo confirmado) Supabase no deja
  // reinvitar: entonces va un enlace de restablecer, que también le deja crear su contraseña.
  let tipo: TipoEnlace = miembro.pendiente ? "invite" : "recovery";
  let enlace = await generarEnlaceAuth(tipo, miembro.correo);
  if (!enlace.ok && tipo === "invite") {
    tipo = "recovery";
    enlace = await generarEnlaceAuth(tipo, miembro.correo);
  }
  if (!enlace.ok || enlace.userId !== userId) return error("No se pudo generar el enlace. Inténtalo otra vez.");
  refresh();
  return ok(
    miembro.pendiente ? `Enlace nuevo para ${miembro.nombre}. El anterior ya no sirve.` : `Enlace para que ${miembro.nombre} cree una contraseña nueva. Su contraseña actual sigue funcionando hasta que la cambie.`,
    { tokenHash: enlace.tokenHash, tipo, origen: await origenDeLaPeticion() },
  );
}

export async function cambiarRolAction(_anterior: EstadoEquipo, formData: FormData): Promise<EstadoEquipo> {
  const { restauranteId } = await requerirPanel("admin");
  const userId = String(formData.get("userId") ?? "");
  const rolActual = formData.get("rolActual");
  const rolNuevo = formData.get("rolNuevo");
  if (!UUID.test(userId) || !esRol(rolActual) || !esRolInvitable(rolNuevo) || rolActual === rolNuevo) {
    return error(mensajeError("INVALID_ROLE"));
  }
  const r = await cambiarRol(restauranteId, userId, rolActual, rolNuevo);
  if (!r.ok) return error(mensajeError(r.codigo));
  refresh();
  return ok(`Rol cambiado: de ${NOMBRE_ROL[rolActual]} a ${NOMBRE_ROL[rolNuevo]}.`);
}

export async function cambiarEstadoAction(_anterior: EstadoEquipo, formData: FormData): Promise<EstadoEquipo> {
  const { restauranteId } = await requerirPanel("admin");
  const userId = String(formData.get("userId") ?? "");
  const activo = formData.get("activo");
  const motivo = validarMotivo(formData.get("motivo"));
  if (!UUID.test(userId) || (activo !== "true" && activo !== "false")) return error(mensajeError("NOT_MEMBER"));
  if (!motivo.ok) return error(motivo.error);
  const r = await cambiarEstado(restauranteId, userId, activo === "true", motivo.motivo);
  if (!r.ok) return error(mensajeError(r.codigo));
  refresh();
  return ok(activo === "true" ? "Reactivado: puede volver a entrar." : "Desactivado: pierde el acceso en su siguiente página.");
}
