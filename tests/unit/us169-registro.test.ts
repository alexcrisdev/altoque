import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { destinoTrasGoogle, googleActivo, RUTA_REGISTRO_RESTAURANTE, RUTA_SIN_INVITACION, siguienteSeguro } from "../../src/features/auth/google-logica";
import { mensajeErrorRegistro, validarRestaurante } from "../../src/features/registro/logica";
import { TUTORIALES_ADMIN } from "../../src/features/ia/tutoriales-admin/tutoriales";

describe("US-169 · registro del dueño (validación)", () => {
  it("nombre del restaurante 2–80, local 2–60 y persona 2–80, sin espacios de más", () => {
    expect(validarRestaurante({ nombre: "  Sanguchería   Ñaña ", local: " La Molina ", persona: "Rosa  Pérez" }))
      .toEqual({ ok: true, valor: { nombre: "Sanguchería Ñaña", local: "La Molina", persona: "Rosa Pérez" } });
    const malo = validarRestaurante({ nombre: "A", local: "x".repeat(61), persona: "" });
    expect(malo.ok).toBe(false);
    if (!malo.ok) expect(Object.keys(malo.errores).sort()).toEqual(["local", "nombre", "persona"]);
    expect(validarRestaurante({ nombre: "x".repeat(81), local: "Local", persona: "Ro" }).ok).toBe(false);
    expect(validarRestaurante({}).ok).toBe(false);
  });

  it("traduce los errores de la base", () => {
    expect(mensajeErrorRegistro("ALREADY_HAS_RESTAURANT")).toMatch(/ya pertenece a un restaurante/);
    expect(mensajeErrorRegistro("INVALID_BRANCH_NAME")).toMatch(/local/);
    expect(mensajeErrorRegistro("otro")).toMatch(/No se pudo crear/);
  });

  it("la migración crea todo en una función security definer, con search_path vacío, solo para authenticated", () => {
    const sql = readFileSync("supabase/migrations/20261130120000_us169_crear_restaurante_propio.sql", "utf8");
    expect(sql).toMatch(/create or replace function public\.crear_restaurante_propio\(p_nombre text, p_local text, p_nombre_persona text\)/);
    expect(sql).toMatch(/security definer\s+set search_path = ''/);
    expect(sql).toMatch(/revoke execute on function public\.crear_restaurante_propio\(text, text, text\) from public, anon;/);
    expect(sql).toMatch(/grant execute on function public\.crear_restaurante_propio\(text, text, text\) to authenticated;/);
    expect(sql).toMatch(/ALREADY_HAS_RESTAURANT/);
    expect(sql).not.toMatch(/drop |alter table|create policy|disable row level security/i); // aditiva
  });
});

describe("US-169 · «Continuar con Google»", () => {
  it("el botón solo aparece con NEXT_PUBLIC_GOOGLE_LOGIN=1", () => {
    expect(googleActivo("1")).toBe(true);
    for (const v of [undefined, "", "0", "true", "si"]) expect(googleActivo(v)).toBe(false);
  });

  it("«next» solo acepta rutas internas (nada de redirecciones abiertas)", () => {
    expect(siguienteSeguro("/registro/restaurante")).toBe("/registro/restaurante");
    expect(siguienteSeguro("/admin/pedidos?periodo=7d")).toBe("/admin/pedidos?periodo=7d");
    for (const malo of [
      "https://malo.com", "//malo.com", "/\\malo.com", "\\\\malo.com", "malo.com", "javascript:alert(1)",
      "/javascript:alert(1)", "/admin\n", "/%0d%0aSet-Cookie", "", null, undefined, 42, `/${"a".repeat(250)}`,
    ]) {
      const r = siguienteSeguro(malo);
      if (r !== null) expect(new URL(r, "https://altoque.pe").origin).toBe("https://altoque.pe");
      else expect(r).toBeNull();
    }
    expect(siguienteSeguro("//malo.com")).toBeNull();
    expect(siguienteSeguro("https://malo.com")).toBeNull();
  });

  it("después de Google: con roles a su panel; desde /registro sin restaurante a crearlo; si no, sin acceso", () => {
    expect(destinoTrasGoogle(["WAITER"], null)).toBe("/mesero");
    expect(destinoTrasGoogle(["OWNER"], RUTA_REGISTRO_RESTAURANTE)).toBe("/admin"); // ya tiene restaurante
    expect(destinoTrasGoogle(["OWNER"], "/admin/equipo")).toBe("/admin/equipo");
    expect(destinoTrasGoogle(["WAITER"], "/admin/equipo")).toBe("/mesero"); // panel ajeno: al suyo
    expect(destinoTrasGoogle([], RUTA_REGISTRO_RESTAURANTE)).toBe("/registro/restaurante");
    expect(destinoTrasGoogle([], null)).toBe(RUTA_SIN_INVITACION);
    expect(destinoTrasGoogle([], "/admin")).toBe("/sin-acceso?motivo=sin-invitacion");
  });

  it("la ruta /auth/callback cambia el código por la sesión en el servidor y valida «next»", () => {
    const ruta = readFileSync("src/app/auth/callback/route.ts", "utf8");
    expect(ruta).toMatch(/exchangeCodeForSession\(codigo\)/);
    expect(ruta).toMatch(/siguienteSeguro\(parametros\.get\("next"\)\)/);
    expect(ruta).toMatch(/destinoTrasGoogle\(roles, siguiente\)/);
  });
});

describe("US-169 · tutorial «Invitar a mi personal»", () => {
  it("está en la lista fija, en «Mi restaurante», y lleva a Equipo", () => {
    const t = TUTORIALES_ADMIN.find((x) => x.id === "invitar-personal");
    expect(t).toMatchObject({ grupo: "Mi restaurante", nombre: "Invitar a mi personal", ruta: "/admin/equipo" });
    expect(t?.pasos.map((p) => p.objetivo)).toEqual(["invitar-persona", "nombre-invitado", "correo-invitado", "rol-invitado", "enviar-invitacion"]);
  });
});
