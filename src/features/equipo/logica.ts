// US-169: reglas puras de la sección «Equipo». Las mismas reglas las aplica la base de datos
// (funciones equipo_* y trigger de «nunca sin dueño»); aquí sirven para mostrar solo los
// botones permitidos y dar mensajes claros. Sin "@/": la importan las pruebas unitarias.
import type { Rol } from "../auth/permisos";

export const ROLES_INVITABLES = ["ADMIN", "WAITER", "KITCHEN", "CASHIER"] as const;
export type RolInvitable = (typeof ROLES_INVITABLES)[number];

export const NOMBRE_ROL: Readonly<Record<Rol, string>> = {
  OWNER: "Dueño",
  ADMIN: "Administrador",
  WAITER: "Mesero",
  KITCHEN: "Cocina",
  CASHIER: "Caja",
};

const ORDEN_ROL: readonly Rol[] = ["OWNER", "ADMIN", "WAITER", "KITCHEN", "CASHIER"];

export function esRolInvitable(valor: unknown): valor is RolInvitable {
  return typeof valor === "string" && (ROLES_INVITABLES as readonly string[]).includes(valor);
}

export function esRol(valor: unknown): valor is Rol {
  return typeof valor === "string" && (ORDEN_ROL as readonly string[]).includes(valor);
}

// ---------------------------------------------------------------- validaciones
export const NOMBRE_MIN = 2;
export const NOMBRE_MAX = 80;
export const MOTIVO_MAX = 200;
const CORREO = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normalizarCorreo(valor: string): string {
  return valor.trim().toLowerCase();
}

export function correoValido(correo: string): boolean {
  return correo.length <= 254 && CORREO.test(correo);
}

export function normalizarNombre(valor: string): string {
  return valor.trim().replace(/\s+/g, " ");
}

export type Invitacion = { nombre: string; correo: string; rol: RolInvitable };
export type ErroresInvitacion = Partial<Record<keyof Invitacion, string>>;

export function validarInvitacion(datos: { nombre?: unknown; correo?: unknown; rol?: unknown }):
  | { ok: true; valor: Invitacion }
  | { ok: false; errores: ErroresInvitacion } {
  const nombre = normalizarNombre(typeof datos.nombre === "string" ? datos.nombre : "");
  const correo = normalizarCorreo(typeof datos.correo === "string" ? datos.correo : "");
  const errores: ErroresInvitacion = {};
  if (nombre.length < NOMBRE_MIN || nombre.length > NOMBRE_MAX) {
    errores.nombre = `Escribe un nombre de ${NOMBRE_MIN} a ${NOMBRE_MAX} caracteres.`;
  }
  if (!correoValido(correo)) errores.correo = "Escribe un correo válido (por ejemplo ana@gmail.com).";
  if (!esRolInvitable(datos.rol)) errores.rol = "Elige un rol: Administrador, Mesero, Cocina o Caja.";
  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { nombre, correo, rol: datos.rol as RolInvitable } };
}

export function validarMotivo(valor: unknown): { ok: true; motivo: string | null } | { ok: false; error: string } {
  const motivo = typeof valor === "string" ? valor.trim() : "";
  if (motivo.length > MOTIVO_MAX) return { ok: false, error: `El motivo puede tener hasta ${MOTIVO_MAX} caracteres.` };
  return { ok: true, motivo: motivo || null };
}

// ---------------------------------------------------------------- equipo
export type EstadoMiembro = "activo" | "invitado" | "desactivado";

export const TEXTO_ESTADO: Readonly<Record<EstadoMiembro, string>> = {
  activo: "Activo",
  invitado: "Invitado sin entrar aún",
  desactivado: "Desactivado",
};

export type Miembro = {
  userId: string;
  nombre: string;
  correo: string;
  roles: Rol[];
  activo: boolean;
  pendiente: boolean;
  ultimoAcceso: string | null;
  estado: EstadoMiembro;
};

export type MembresiaFila = { userId: string; rol: Rol; activo: boolean };
export type DatosAuthFila = {
  userId: string;
  nombre: string | null;
  correo: string | null;
  ultimoAcceso: string | null;
  pendiente: boolean;
};

export function estadoMiembro(activo: boolean, pendiente: boolean): EstadoMiembro {
  if (!activo) return "desactivado";
  return pendiente ? "invitado" : "activo";
}

// Una fila por persona: sus roles en el restaurante y si tiene alguno activo.
// Orden: dueños, luego activos, invitados y desactivados; dentro, por nombre.
export function armarEquipo(membresias: readonly MembresiaFila[], datos: readonly DatosAuthFila[]): Miembro[] {
  const porId = new Map(datos.map((d) => [d.userId, d]));
  const agrupado = new Map<string, { roles: Set<Rol>; activo: boolean }>();
  for (const m of membresias) {
    const actual = agrupado.get(m.userId) ?? { roles: new Set<Rol>(), activo: false };
    actual.roles.add(m.rol);
    actual.activo ||= m.activo;
    agrupado.set(m.userId, actual);
  }
  const equipo = [...agrupado].map(([userId, { roles, activo }]): Miembro => {
    const d = porId.get(userId);
    const pendiente = d?.pendiente ?? false;
    return {
      userId,
      nombre: d?.nombre?.trim() || "Sin nombre",
      correo: d?.correo ?? "",
      roles: ORDEN_ROL.filter((rol) => roles.has(rol)),
      activo,
      pendiente,
      ultimoAcceso: d?.ultimoAcceso ?? null,
      estado: estadoMiembro(activo, pendiente),
    };
  });
  const peso = (m: Miembro) => (m.roles.includes("OWNER") ? 0 : 1) * 10 + ["activo", "invitado", "desactivado"].indexOf(m.estado);
  return equipo.sort((a, b) => peso(a) - peso(b) || a.nombre.localeCompare(b.nombre, "es"));
}

export function duenosActivos(equipo: readonly Miembro[]): number {
  return equipo.filter((m) => m.activo && m.roles.includes("OWNER")).length;
}

// ¿Este cambio dejaría al restaurante sin un dueño activo?
export function dejaSinDueno(
  equipo: readonly Miembro[],
  userId: string,
  cambio: { tipo: "desactivar" } | { tipo: "cambiar-rol"; rolActual: Rol },
): boolean {
  const miembro = equipo.find((m) => m.userId === userId);
  if (!miembro?.activo || !miembro.roles.includes("OWNER")) return false;
  if (cambio.tipo === "cambiar-rol" && cambio.rolActual !== "OWNER") return false;
  return duenosActivos(equipo) <= 1;
}

export type Actor = { userId: string; roles: readonly Rol[] };
export type Permisos = {
  cambiarRol: boolean;
  desactivar: boolean;
  reactivar: boolean;
  restablecer: boolean;
  nuevoEnlace: boolean;
};
export const SIN_PERMISOS: Permisos = { cambiarRol: false, desactivar: false, reactivar: false, restablecer: false, nuevoEnlace: false };

// Qué puede hacer quien mira la pantalla con cada persona.
export function permisosSobre(actor: Actor, miembro: Miembro, equipo: readonly Miembro[]): Permisos {
  const esDueno = actor.roles.includes("OWNER");
  if (!esDueno && !actor.roles.includes("ADMIN")) return SIN_PERMISOS;
  if (actor.userId === miembro.userId) return SIN_PERMISOS; // nadie se cambia a sí mismo
  if (miembro.roles.includes("OWNER") && !esDueno) return SIN_PERMISOS; // el admin no toca al dueño
  const ultimoDueno = dejaSinDueno(equipo, miembro.userId, { tipo: "desactivar" });
  return {
    cambiarRol: miembro.activo && rolesCambiables(miembro, equipo).length > 0,
    desactivar: miembro.activo && !ultimoDueno,
    reactivar: !miembro.activo,
    restablecer: miembro.activo && !miembro.pendiente,
    nuevoEnlace: miembro.activo && miembro.pendiente,
  };
}

// Roles que se pueden reemplazar (el Dueño solo si queda otro dueño activo).
export function rolesCambiables(miembro: Miembro, equipo: readonly Miembro[]): Rol[] {
  return miembro.roles.filter((rol) => rol !== "OWNER" || !dejaSinDueno(equipo, miembro.userId, { tipo: "cambiar-rol", rolActual: rol }));
}

// Roles nuevos posibles para una persona: los invitables que aún no tiene.
export function rolesNuevos(miembro: Miembro): RolInvitable[] {
  return ROLES_INVITABLES.filter((rol) => !miembro.roles.includes(rol));
}

// ---------------------------------------------------------------- textos
const ERRORES_BASE: Readonly<Record<string, string>> = {
  FORBIDDEN: "No tienes permiso para hacer ese cambio.",
  SELF_FORBIDDEN: "No puedes cambiar tu propio rol ni desactivarte.",
  NOT_MEMBER: "Esa persona no es parte de tu equipo.",
  NOT_FOUND: "No encontramos esa cuenta.",
  LAST_OWNER: "Tu restaurante necesita al menos un dueño activo.",
  ALREADY_MEMBER: "Esa persona ya es parte de tu equipo. Búscala en la lista.",
  ALREADY_HAS_ROLE: "Esa persona ya tiene ese rol.",
  INVALID_ROLE: "Elige un rol válido.",
  INVALID_NAME: `Escribe un nombre de ${NOMBRE_MIN} a ${NOMBRE_MAX} caracteres.`,
  INVALID_REASON: `El motivo puede tener hasta ${MOTIVO_MAX} caracteres.`,
  NO_CHANGE: "Esa persona ya estaba así. Recarga la página.",
  INACTIVE: "Primero reactiva a esa persona.",
  ACCOUNT_EXISTS: "Ese correo ya tiene una cuenta en AlToque. Por ahora solo puedes invitar correos nuevos.",
};

// Traduce el código que devuelve la base (mensaje de la excepción) a un texto para el dueño.
export function mensajeError(codigo: string | null | undefined): string {
  // El más largo primero: «SELF_FORBIDDEN» contiene «FORBIDDEN».
  const clave = Object.keys(ERRORES_BASE).sort((a, b) => b.length - a.length).find((c) => codigo === c || codigo?.includes(c));
  return clave ? ERRORES_BASE[clave] : "No se pudo guardar el cambio. Inténtalo otra vez.";
}

const FECHA_LIMA = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric" });
const HORA_LIMA = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", hour12: false });

export function textoFecha(iso: string | null, ahora = new Date()): string {
  if (!iso) return "Nunca";
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "Nunca";
  const dia = FECHA_LIMA.format(fecha);
  return dia === FECHA_LIMA.format(ahora) ? `Hoy, ${HORA_LIMA.format(fecha)}` : `${dia}, ${HORA_LIMA.format(fecha)}`;
}

// ---------------------------------------------------------------- historial
export type AccionCambio = "INVITE" | "ADD_EXISTING" | "ROLE_CHANGE" | "DEACTIVATE" | "REACTIVATE" | "RESET_ACCESS";
export type Cambio = {
  id: string;
  accion: AccionCambio;
  actorId: string | null;
  objetivoId: string | null;
  rolAnterior: Rol | null;
  rolNuevo: Rol | null;
  motivo: string | null;
  fecha: string;
};

export const MAX_HISTORIAL = 50;

export function describirCambio(cambio: Cambio, nombres: ReadonlyMap<string, string>): string {
  const quien = (cambio.actorId && nombres.get(cambio.actorId)) || "Alguien";
  const aQuien = (cambio.objetivoId && nombres.get(cambio.objetivoId)) || "una persona";
  const rol = (r: Rol | null) => (r ? NOMBRE_ROL[r] : "—");
  switch (cambio.accion) {
    case "INVITE": return cambio.rolNuevo ? `${quien} invitó a ${aQuien} como ${rol(cambio.rolNuevo)}` : `${quien} generó un enlace de invitación nuevo para ${aQuien}`;
    case "ADD_EXISTING": return `${quien} agregó a ${aQuien} (ya tenía cuenta) como ${rol(cambio.rolNuevo)}`;
    case "ROLE_CHANGE": return `${quien} cambió el rol de ${aQuien} de ${rol(cambio.rolAnterior)} a ${rol(cambio.rolNuevo)}`;
    case "DEACTIVATE": return `${quien} desactivó a ${aQuien}${cambio.motivo ? `. Motivo: ${cambio.motivo}` : ""}`;
    case "REACTIVATE": return `${quien} reactivó a ${aQuien}${cambio.motivo ? `. Motivo: ${cambio.motivo}` : ""}`;
    case "RESET_ACCESS": return `${quien} generó un enlace para que ${aQuien} cree una contraseña nueva`;
  }
}
