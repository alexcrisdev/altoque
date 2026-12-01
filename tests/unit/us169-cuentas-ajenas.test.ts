import { beforeEach, describe, expect, it, vi } from "vitest";

// US-169 (revisión Sprint 12): invitar un correo que ya tiene cuenta NO la agrega al equipo, y
// «Restablecer acceso» rechazado por la base (FORBIDDEN) no genera ningún enlace.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers({ host: "localhost:3000" })) }));
vi.mock("@/features/auth/sesion", () => ({ requerirPanel: vi.fn() }));
vi.mock("../../src/features/equipo/equipo", () => ({
  agregarMiembro: vi.fn(), borrarCuentaRecienCreada: vi.fn(), buscarCuentaPorCorreo: vi.fn(), cambiarEstado: vi.fn(),
  cambiarRol: vi.fn(), generarEnlaceAuth: vi.fn(), listarEquipo: vi.fn(), registrarEnlace: vi.fn(),
}));

import { requerirPanel } from "@/features/auth/sesion";
import { generarEnlaceAction, invitarAction } from "../../src/features/equipo/actions";
import {
  agregarMiembro, buscarCuentaPorCorreo, generarEnlaceAuth, listarEquipo, registrarEnlace,
} from "../../src/features/equipo/equipo";
import type { Miembro } from "../../src/features/equipo/logica";

const RESTAURANTE = "10000000-0000-0000-0000-000000000001";
const DUENO = "11111111-1111-4111-8111-111111111111";
const MESERO = "22222222-2222-4222-8222-222222222222";

function formulario(datos: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}
const miembro = (parcial: Partial<Miembro> & Pick<Miembro, "userId" | "roles">): Miembro => ({
  nombre: "Ana", correo: "ana@x.pe", activo: true, pendiente: false, ultimoAcceso: null, estado: "activo", ...parcial,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requerirPanel).mockResolvedValue({ restauranteId: RESTAURANTE, usuario: { id: DUENO }, roles: ["OWNER"] } as never);
});

describe("US-169 · invitar un correo que ya tiene cuenta", () => {
  it("responde con un aviso y NO la agrega al equipo ni crea enlaces", async () => {
    vi.mocked(buscarCuentaPorCorreo).mockResolvedValue("33333333-3333-4333-8333-333333333333");
    const r = await invitarAction({ tipo: "inicial", mensaje: "" }, formulario({ nombre: "Otra Persona", correo: "dueno@otro.pe", rol: "WAITER" }));
    expect(r.tipo).toBe("error");
    expect(r.mensaje).toBe("Ese correo ya tiene una cuenta en AlToque. Por ahora solo puedes invitar correos nuevos.");
    expect(r.enlace).toBeUndefined();
    expect(agregarMiembro).not.toHaveBeenCalled();
    expect(generarEnlaceAuth).not.toHaveBeenCalled();
    // No revela a qué restaurante pertenece la cuenta.
    expect(r.mensaje).not.toMatch(/restaurante (de|del) /i);
  });

  it("un correo nuevo sí se invita (como antes)", async () => {
    vi.mocked(buscarCuentaPorCorreo).mockResolvedValue(null);
    vi.mocked(generarEnlaceAuth).mockResolvedValue({ ok: true, userId: MESERO, tokenHash: "a".repeat(56) });
    vi.mocked(agregarMiembro).mockResolvedValue({ ok: true });
    const r = await invitarAction({ tipo: "inicial", mensaje: "" }, formulario({ nombre: "Nuevo Mesero", correo: "nuevo@x.pe", rol: "WAITER" }));
    expect(r.tipo).toBe("ok");
    expect(agregarMiembro).toHaveBeenCalledWith(RESTAURANTE, MESERO, "Nuevo Mesero", "WAITER", true);
  });
});

describe("US-169 · «Restablecer acceso» solo con personal propio", () => {
  it("si la base responde FORBIDDEN, avisa sin detalles y no genera el enlace", async () => {
    vi.mocked(listarEquipo).mockResolvedValue([miembro({ userId: DUENO, roles: ["OWNER"] }), miembro({ userId: MESERO, roles: ["WAITER"] })]);
    vi.mocked(registrarEnlace).mockResolvedValue({ ok: false, codigo: "FORBIDDEN" });
    const r = await generarEnlaceAction({ tipo: "inicial", mensaje: "" }, formulario({ userId: MESERO }));
    expect(r.tipo).toBe("error");
    expect(r.mensaje).toBe("No se puede generar un enlace para esta cuenta: solo para personal que trabaja únicamente en tu restaurante.");
    expect(generarEnlaceAuth).not.toHaveBeenCalled();
  });
});
