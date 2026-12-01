import { describe, expect, it } from "vitest";
import {
  armarEquipo, dejaSinDueno, describirCambio, estadoMiembro, mensajeError, normalizarCorreo, permisosSobre,
  rolesCambiables, rolesNuevos, SIN_PERMISOS, textoFecha, validarInvitacion, validarMotivo,
  type Cambio, type Miembro,
} from "../../src/features/equipo/logica";
import {
  armarEnlace, entroConEnlace, leerTipoEnlace, leerTokenEnlace, origenApp, textoVigencia, validarContrasenaNueva,
} from "../../src/features/auth/enlaces-logica";
import { readFileSync } from "node:fs";

const miembro = (parcial: Partial<Miembro> & Pick<Miembro, "userId">): Miembro => ({
  nombre: parcial.userId, correo: `${parcial.userId}@x.pe`, roles: ["WAITER"], activo: true, pendiente: false,
  ultimoAcceso: null, estado: "activo", ...parcial,
});

const dueno = miembro({ userId: "dueno", roles: ["OWNER"] });
const admin = miembro({ userId: "admin", roles: ["ADMIN"] });
const mesero = miembro({ userId: "mesero" });
const invitado = miembro({ userId: "invitado", pendiente: true, estado: "invitado" });
const fuera = miembro({ userId: "fuera", activo: false, estado: "desactivado" });
const equipo = [dueno, admin, mesero, invitado, fuera];

describe("US-169 · quién puede hacer qué", () => {
  it("el dueño gestiona a todos menos a sí mismo", () => {
    const actor = { userId: "dueno", roles: ["OWNER"] as const };
    expect(permisosSobre(actor, dueno, equipo)).toEqual(SIN_PERMISOS);
    expect(permisosSobre(actor, admin, equipo)).toEqual({ cambiarRol: true, desactivar: true, reactivar: false, restablecer: true, nuevoEnlace: false });
    expect(permisosSobre(actor, invitado, equipo)).toMatchObject({ nuevoEnlace: true, restablecer: false });
    expect(permisosSobre(actor, fuera, equipo)).toEqual({ cambiarRol: false, desactivar: false, reactivar: true, restablecer: false, nuevoEnlace: false });
  });

  it("el admin no ve botones sobre el dueño ni sobre sí mismo, pero sí sobre el resto", () => {
    const actor = { userId: "admin", roles: ["ADMIN"] as const };
    expect(permisosSobre(actor, dueno, equipo)).toEqual(SIN_PERMISOS);
    expect(permisosSobre(actor, admin, equipo)).toEqual(SIN_PERMISOS);
    expect(permisosSobre(actor, mesero, equipo).desactivar).toBe(true);
  });

  it("mesero, cocina o caja no gestionan a nadie", () => {
    expect(permisosSobre({ userId: "mesero", roles: ["WAITER"] }, admin, equipo)).toEqual(SIN_PERMISOS);
  });

  it("nunca deja al restaurante sin un dueño activo", () => {
    const otroDueno = miembro({ userId: "dueno2", roles: ["OWNER", "ADMIN"] });
    expect(dejaSinDueno(equipo, "dueno", { tipo: "desactivar" })).toBe(true);
    expect(dejaSinDueno(equipo, "dueno", { tipo: "cambiar-rol", rolActual: "OWNER" })).toBe(true);
    expect(dejaSinDueno([...equipo, otroDueno], "dueno", { tipo: "desactivar" })).toBe(false);
    expect(dejaSinDueno([dueno, otroDueno], "dueno2", { tipo: "cambiar-rol", rolActual: "ADMIN" })).toBe(false);
    // Con dos dueños, uno puede cambiar el rol Dueño del otro; con uno solo, ese rol no se cambia.
    expect(rolesCambiables(otroDueno, [dueno, otroDueno])).toEqual(["OWNER", "ADMIN"]);
    expect(rolesCambiables(dueno, [dueno, admin])).toEqual([]);
    expect(permisosSobre({ userId: "dueno2", roles: ["OWNER"] }, dueno, [dueno, otroDueno]).desactivar).toBe(true);
  });

  it("los roles nuevos son los invitables que aún no tiene (Dueño nunca)", () => {
    expect(rolesNuevos(mesero)).toEqual(["ADMIN", "KITCHEN", "CASHIER"]);
    expect(rolesNuevos(dueno)).not.toContain("OWNER");
  });
});

describe("US-169 · validaciones", () => {
  it("correo en minúsculas y validado; nombre de 2 a 80; rol invitable", () => {
    expect(validarInvitacion({ nombre: "  Ana   Pérez ", correo: " Ana.Perez@Gmail.COM ", rol: "WAITER" }))
      .toEqual({ ok: true, valor: { nombre: "Ana Pérez", correo: "ana.perez@gmail.com", rol: "WAITER" } });
    const malo = validarInvitacion({ nombre: "A", correo: "ana@", rol: "OWNER" });
    expect(malo.ok).toBe(false);
    if (!malo.ok) expect(Object.keys(malo.errores).sort()).toEqual(["correo", "nombre", "rol"]);
    expect(validarInvitacion({ nombre: "x".repeat(81), correo: "a@b.pe", rol: "ADMIN" }).ok).toBe(false);
    expect(validarInvitacion({ nombre: "Lu", correo: "a@b.pe", rol: "CASHIER" }).ok).toBe(true);
    expect(normalizarCorreo(" X@Y.PE ")).toBe("x@y.pe");
  });

  it("motivo opcional de hasta 200 caracteres", () => {
    expect(validarMotivo("   ")).toEqual({ ok: true, motivo: null });
    expect(validarMotivo(" Renunció ")).toEqual({ ok: true, motivo: "Renunció" });
    expect(validarMotivo("x".repeat(201)).ok).toBe(false);
  });

  it("contraseña nueva: mínimo 8, máximo 72 y repetida igual", () => {
    expect(validarContrasenaNueva("corta", "corta")).toMatch(/al menos 8/);
    expect(validarContrasenaNueva("        ", "        ")).toMatch(/espacios/);
    expect(validarContrasenaNueva("larga-123", "larga-124")).toMatch(/no coinciden/);
    expect(validarContrasenaNueva("x".repeat(73), "x".repeat(73))).toMatch(/hasta 72/);
    expect(validarContrasenaNueva("larga-123", "larga-123")).toBeNull();
  });

  it("traduce los errores de la base", () => {
    expect(mensajeError("LAST_OWNER")).toMatch(/al menos un dueño/);
    expect(mensajeError("SELF_FORBIDDEN")).toMatch(/propio rol/);
    expect(mensajeError("algo raro")).toMatch(/No se pudo/);
  });
});

describe("US-169 · equipo e historial", () => {
  it("agrupa los roles por persona, calcula el estado y ordena dueños primero", () => {
    const filas = armarEquipo(
      [
        { userId: "b", rol: "WAITER", activo: true }, { userId: "b", rol: "CASHIER", activo: true },
        { userId: "c", rol: "KITCHEN", activo: false }, { userId: "a", rol: "OWNER", activo: true },
        { userId: "d", rol: "WAITER", activo: true },
      ],
      [
        { userId: "a", nombre: "Zoe", correo: "z@x.pe", ultimoAcceso: "2026-11-29T15:00:00Z", pendiente: false },
        { userId: "b", nombre: "Beto", correo: "b@x.pe", ultimoAcceso: null, pendiente: false },
        { userId: "c", nombre: "Ceci", correo: "c@x.pe", ultimoAcceso: null, pendiente: true },
        { userId: "d", nombre: "Ana", correo: "a@x.pe", ultimoAcceso: null, pendiente: true },
      ],
    );
    expect(filas.map((f) => [f.nombre, f.estado])).toEqual([["Zoe", "activo"], ["Beto", "activo"], ["Ana", "invitado"], ["Ceci", "desactivado"]]);
    expect(filas[1].roles).toEqual(["WAITER", "CASHIER"]);
    expect(estadoMiembro(false, true)).toBe("desactivado");
  });

  it("describe cada cambio del historial en español", () => {
    const nombres = new Map([["d", "Dueño Demo"], ["m", "Luis"]]);
    const base: Cambio = { id: "1", accion: "INVITE", actorId: "d", objetivoId: "m", rolAnterior: null, rolNuevo: "WAITER", motivo: null, fecha: "" };
    expect(describirCambio(base, nombres)).toBe("Dueño Demo invitó a Luis como Mesero");
    expect(describirCambio({ ...base, rolNuevo: null }, nombres)).toMatch(/enlace de invitación nuevo para Luis/);
    expect(describirCambio({ ...base, accion: "ROLE_CHANGE", rolAnterior: "WAITER", rolNuevo: "CASHIER" }, nombres)).toBe("Dueño Demo cambió el rol de Luis de Mesero a Caja");
    expect(describirCambio({ ...base, accion: "DEACTIVATE", motivo: "Renunció" }, nombres)).toBe("Dueño Demo desactivó a Luis. Motivo: Renunció");
    expect(describirCambio({ ...base, accion: "RESET_ACCESS", actorId: null }, nombres)).toMatch(/^Alguien generó un enlace/);
    expect(describirCambio({ ...base, accion: "ADD_EXISTING" }, nombres)).toMatch(/ya tenía cuenta/);
  });

  it("muestra el último acceso en hora de Lima", () => {
    const ahora = new Date("2026-11-29T20:00:00Z");
    expect(textoFecha(null, ahora)).toBe("Nunca");
    expect(textoFecha("2026-11-29T19:05:00Z", ahora)).toBe("Hoy, 14:05");
    expect(textoFecha("2026-11-28T03:00:00Z", ahora)).toBe("27/11/2026, 22:00");
  });
});

describe("US-169 · enlaces de acceso", () => {
  it("arma el enlace a /auth/confirmar con el token y el tipo", () => {
    const enlace = armarEnlace("https://altoque.pe", "abc123def456abc123def456", "invite");
    expect(enlace).toBe("https://altoque.pe/auth/confirmar?token_hash=abc123def456abc123def456&type=invite");
    expect(leerTipoEnlace("recovery")).toBe("recovery");
    expect(leerTipoEnlace("magiclink")).toBeNull();
    expect(leerTokenEnlace("a".repeat(56))).toBe("a".repeat(56));
    expect(leerTokenEnlace("<script>")).toBeNull();
    expect(textoVigencia(1)).toBe("Vence en 1 hora");
    expect(textoVigencia(24)).toBe("Vence en 24 horas");
  });

  it("usa el mismo sitio de la petición (https salvo en local) y si no, el respaldo", () => {
    expect(origenApp("altoque.vercel.app", "https", "x")).toBe("https://altoque.vercel.app");
    expect(origenApp("localhost:3300", null, "x")).toBe("http://localhost:3300");
    expect(origenApp("evil.com/ruta", "https", "https://altoque.pe/")).toBe("https://altoque.pe");
    expect(origenApp(null, null, "https://altoque.pe")).toBe("https://altoque.pe");
  });

  it("solo una sesión abierta por un enlace en la última hora crea contraseña sin la anterior", () => {
    const ahora = Date.UTC(2026, 10, 29, 12);
    const seg = ahora / 1000;
    expect(entroConEnlace([{ method: "otp", timestamp: seg - 60 }], ahora)).toBe(true);
    expect(entroConEnlace([{ method: "otp", timestamp: seg - 2 * 3600 }], ahora)).toBe(false);
    expect(entroConEnlace([{ method: "password", timestamp: seg }], ahora)).toBe(false);
    expect(entroConEnlace([{ method: "oauth", timestamp: seg }], ahora)).toBe(false);
    expect(entroConEnlace(undefined, ahora)).toBe(false);
  });

  it("revisión Sprint 12: sin la hora de entrada el enlace no sirve (la ventana de 1 hora sí vence)", () => {
    const ahora = Date.UTC(2026, 11, 1, 12);
    const seg = ahora / 1000;
    expect(entroConEnlace(["otp"], ahora)).toBe(false);
    expect(entroConEnlace([{ method: "otp" }], ahora)).toBe(false);
    expect(entroConEnlace([{ method: "recovery", timestamp: Number.NaN }], ahora)).toBe(false);
    expect(entroConEnlace([{ method: "otp", timestamp: seg - 59 * 60 }], ahora)).toBe(true);
    expect(entroConEnlace([{ method: "otp", timestamp: seg - 61 * 60 }], ahora)).toBe(false);
    // Una hora en el futuro tampoco (reloj adelantado o dato alterado).
    expect(entroConEnlace([{ method: "otp", timestamp: seg + 3600 }], ahora)).toBe(false);
  });
});

describe("US-169 · migración y seguridad", () => {
  const sql = readFileSync("supabase/migrations/20261129150000_us169_equipo_y_accesos.sql", "utf8");

  it("las funciones son security definer con search_path vacío", () => {
    const funciones = sql.match(/create or replace function [^(]+/g) ?? [];
    expect(funciones.length).toBeGreaterThanOrEqual(8);
    const bloques = sql.split(/create or replace function /).slice(1);
    for (const bloque of bloques) {
      expect(bloque).toMatch(/security definer/);
      expect(bloque).toMatch(/set search_path = ''/);
    }
  });

  it("las lecturas de Auth solo las llama el servidor (service_role)", () => {
    expect(sql).toMatch(/revoke execute on function public\.equipo_usuario_por_correo\(text\) from public, anon, authenticated/);
    expect(sql).toMatch(/revoke execute on function public\.equipo_datos_auth\(uuid\) from public, anon, authenticated/);
    expect(sql).not.toMatch(/grant execute on function public\.equipo_(usuario_por_correo|datos_auth)[^;]*authenticated/);
  });

  it("el historial no se escribe desde el navegador y no se aflojan políticas", () => {
    expect(sql).toMatch(/revoke all on table public\.staff_changes from public, anon, authenticated/);
    expect(sql).toMatch(/grant select on table public\.staff_changes to authenticated/);
    expect(sql).not.toMatch(/drop policy|alter policy|disable row level security/i);
  });

  it("el enlace nunca se escribe en logs ni en la URL del admin", () => {
    for (const archivo of ["src/features/equipo/actions.ts", "src/features/equipo/equipo.ts", "src/features/auth/cuenta-actions.ts"]) {
      const codigo = readFileSync(archivo, "utf8");
      expect(codigo).not.toMatch(/console\.(log|info|warn|error)/);
      expect(codigo).not.toMatch(/email_otp|action_link/);
    }
    const accion = readFileSync("src/features/auth/cuenta-actions.ts", "utf8");
    expect(accion).toMatch(/redirect\("\/auth\/confirmar\?error=enlace"\)/); // el error no lleva el token
  });
});
