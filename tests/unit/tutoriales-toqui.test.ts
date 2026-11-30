import { afterEach, describe, expect, it, vi } from "vitest";
import {
  agruparPorPantalla, avanzarTour, buscarPorClaves, elementoPerdido, esquemaEleccion, ESPERA_ELEMENTO_MS, ESPERA_OPCIONAL_MS,
  iniciarTour, leerEleccion, leerLista, llegoAlPaso, marcarHecho, marcarPerdido, NINGUNO, pideListaDeTutoriales,
  progresoPrimerosPasos, rutaCoincide, saltarOpcional, situacionDelPaso, teclaEnTour,
} from "../../src/components/toqui/tutorial/logica";
import { clavesGuia, guardarValor, leerValor } from "../../src/components/toqui/tutorial/almacen";
import type { Tutorial } from "../../src/components/toqui/tutorial/tipos";
import { PRIMEROS_PASOS_ADMIN, TUTORIALES_ADMIN } from "../../src/features/ia/tutoriales-admin/tutoriales";

// US-154: motor de tutoriales de Toqui (lógica pura, sin navegador ni IA).

const CON_RUTAS: Tutorial = {
  id: "prueba", grupo: "Prueba", nombre: "Tutorial de prueba", ruta: "/admin/mesas", claves: [["probar"]],
  pasos: [
    { objetivo: "uno", texto: "Toca uno", avanza: { tipo: "tocar" } },
    { objetivo: "dos", texto: "Toca dos", avanza: { tipo: "tocar" } },
    { ruta: "/admin/para-llevar", objetivo: "tres", texto: "Otra pantalla", avanza: { tipo: "siguiente" } },
    { ruta: "/admin/cuentas/[tipo]/[id]", objetivo: "cuatro", texto: "Pantalla con id", avanza: { tipo: "siguiente" } },
  ],
  final: "Fin",
};

describe("motor: avanzar y terminar", () => {
  it("empieza en el paso 1 y lleva a la ruta inicial si la persona está en otra pantalla", () => {
    expect(iniciarTour(CON_RUTAS, { ruta: "/admin/mesas" })).toEqual({
      estado: { id: "prueba", paso: 0, fase: "paso", navegando: false }, navegarA: null,
    });
    expect(iniciarTour(CON_RUTAS, { ruta: "/admin/productos" }).navegarA).toBe("/admin/mesas");
    // Misma ruta pero con «?vista=mostrador»: vuelve a la vista inicial.
    expect(iniciarTour(CON_RUTAS, { ruta: "/admin/mesas", busqueda: "?vista=mostrador" }).navegarA).toBe("/admin/mesas");
  });

  it("avanza paso a paso y al final queda terminado", () => {
    let { estado } = iniciarTour(CON_RUTAS, { ruta: "/admin/mesas" });
    ({ estado } = avanzarTour(estado, CON_RUTAS, "/admin/mesas"));
    expect(estado).toMatchObject({ paso: 1, fase: "paso", navegando: false });
    const ultimo = { ...estado, paso: 3 };
    expect(avanzarTour(ultimo, CON_RUTAS, "/admin/cuentas/mesa/abc").estado).toMatchObject({ fase: "terminado" });
    // Terminado no avanza más.
    const fin = avanzarTour(ultimo, CON_RUTAS, "/admin/cuentas/mesa/abc").estado;
    expect(avanzarTour(fin, CON_RUTAS, "/admin").estado).toBe(fin);
  });
});

describe("motor: saltar a otra ruta", () => {
  it("si el paso siguiente vive en otra pantalla, lleva a esa ruta primero", () => {
    const estado = { id: "prueba", paso: 1, fase: "paso" as const, navegando: false };
    const r = avanzarTour(estado, CON_RUTAS, "/admin/mesas");
    expect(r.navegarA).toBe("/admin/para-llevar");
    expect(r.estado).toMatchObject({ paso: 2, navegando: true });
    expect(situacionDelPaso(r.estado, CON_RUTAS, "/admin/mesas")).toBe("navegando");
    expect(situacionDelPaso(r.estado, CON_RUTAS, "/admin/para-llevar")).toBe("en-ruta");
    expect(llegoAlPaso(r.estado).navegando).toBe(false);
  });

  it("a una ruta con partes variables no se puede llevar: no navega", () => {
    const estado = { id: "prueba", paso: 2, fase: "paso" as const, navegando: false };
    expect(avanzarTour(estado, CON_RUTAS, "/admin/para-llevar").navegarA).toBeNull();
    expect(rutaCoincide("/admin/cuentas/mesa/123", "/admin/cuentas/[tipo]/[id]")).toBe(true);
    expect(rutaCoincide("/admin/cuentas", "/admin/cuentas/[tipo]/[id]")).toBe(false);
    expect(rutaCoincide("/admin/mesas?vista=mostrador", "/admin/mesas")).toBe(true);
  });

  it("si la persona se va a otra pantalla a mitad del tutorial, se le pregunta", () => {
    const estado = { id: "prueba", paso: 0, fase: "paso" as const, navegando: false };
    expect(situacionDelPaso(estado, CON_RUTAS, "/admin/productos")).toBe("fuera-de-ruta");
  });
});

describe("motor: elemento que no existe", () => {
  it("avisa después de esperar a que cargue la pantalla, no antes", () => {
    expect(elementoPerdido(0, ESPERA_ELEMENTO_MS - 1, false)).toBe(false);
    expect(elementoPerdido(0, ESPERA_ELEMENTO_MS, false)).toBe(true);
    expect(elementoPerdido(0, ESPERA_ELEMENTO_MS * 2, true)).toBe(false);
  });

  it("marcarPerdido pasa a «perdido» (avisa y se cierra) y no toca un tutorial terminado", () => {
    const estado = { id: "prueba", paso: 1, fase: "paso" as const, navegando: false };
    expect(marcarPerdido(estado).fase).toBe("perdido");
    expect(avanzarTour(marcarPerdido(estado), CON_RUTAS, "/admin/mesas").estado.fase).toBe("perdido");
    const fin = { ...estado, fase: "terminado" as const };
    expect(marcarPerdido(fin)).toBe(fin);
  });

  it("un paso opcional se salta solo si falta y el siguiente ya se ve", () => {
    const opcional = { objetivo: "x", texto: "x", avanza: { tipo: "tocar" as const }, opcional: true as const };
    expect(saltarOpcional(opcional, false, 0, ESPERA_OPCIONAL_MS)).toBe(true);
    expect(saltarOpcional(opcional, false, null, 99_999)).toBe(false); // la pantalla aún carga
    expect(saltarOpcional(opcional, true, 0, 99_999)).toBe(false);
    expect(saltarOpcional({ ...opcional, opcional: undefined }, false, 0, 99_999)).toBe(false);
  });
});

describe("motor: Escape", () => {
  it("Escape sale del tutorial en cualquier fase; otras teclas no", () => {
    const estado = { id: "prueba", paso: 2, fase: "paso" as const, navegando: true };
    expect(teclaEnTour(estado, "Escape")).toBeNull();
    expect(teclaEnTour({ ...estado, fase: "perdido" }, "Escape")).toBeNull();
    expect(teclaEnTour(estado, "Enter")).toBe(estado);
  });
});

describe("elegir el tutorial por palabras clave (sin IA)", () => {
  it.each([
    ["¿Cómo creo una mesa?", "crear-mesa"],
    ["Enséñame a crear una MESA", "crear-mesa"],
    ["¿Cómo genero el QR de la mesa 4?", "generar-qr"],
    ["¿Cómo genero el QR del mostrador?", "configurar-mostrador"],
    ["quiero cargar un producto nuevo", "crear-producto"],
    ["¿cómo uso autocompletar?", "crear-producto"],
    ["¿Dónde registro el stock de hoy?", "stock-del-dia"],
    ["¿Cómo verifico un Yape?", "verificar-yape"],
  ])("«%s» → %s", (pregunta, id) => {
    expect(buscarPorClaves(pregunta, TUTORIALES_ADMIN)?.id).toBe(id);
  });

  it.each(["¿Cómo me fue hoy?", "¿Cuánto stock me queda?", "¿Cuánto cobré por Yape?", "bienvenida"])("«%s» no es un tutorial", (pregunta) => {
    expect(buscarPorClaves(pregunta, TUTORIALES_ADMIN)).toBeUndefined();
  });

  it("reconoce cuando piden la lista y la agrupa por pantalla, sin la bienvenida", () => {
    expect(pideListaDeTutoriales("¿Qué tutoriales tienes?")).toBe(true);
    expect(pideListaDeTutoriales("¿Qué me puedes enseñar?")).toBe(true);
    expect(pideListaDeTutoriales("¿Cómo me fue hoy?")).toBe(false);
    const grupos = agruparPorPantalla(TUTORIALES_ADMIN);
    // US-157: agrupados por las pestañas del menú (stock en Productos, mostrador en Mesas y QR).
    expect(grupos.map((g) => g.grupo)).toEqual(["Mesas y QR", "Productos", "Cuentas y pagos", "Mi restaurante", "Dashboard"]); // US-169 y US-155
    expect(grupos.flatMap((g) => g.tutoriales.map((t) => t.id))).not.toContain("bienvenida");
  });
});

describe("id que devuelve Claude", () => {
  it("solo acepta un id de la lista fija; uno inventado, oculto o roto es «ninguno»", () => {
    expect(leerEleccion('{"tutorial":"crear-mesa"}', TUTORIALES_ADMIN)).toBe("crear-mesa");
    expect(leerEleccion('{"tutorial":"borrar-restaurante"}', TUTORIALES_ADMIN)).toBe(NINGUNO);
    expect(leerEleccion('{"tutorial":"bienvenida"}', TUTORIALES_ADMIN)).toBe(NINGUNO);
    expect(leerEleccion('{"tutorial":"ninguno"}', TUTORIALES_ADMIN)).toBe(NINGUNO);
    expect(leerEleccion("crear-mesa", TUTORIALES_ADMIN)).toBe(NINGUNO);
    expect(leerEleccion('{"tutorial":7}', TUTORIALES_ADMIN)).toBe(NINGUNO);
    expect(leerEleccion("null", TUTORIALES_ADMIN)).toBe(NINGUNO);
  });

  it("el esquema es un enum con los ids y «ninguno» (sin la bienvenida)", () => {
    const esquema = esquemaEleccion(TUTORIALES_ADMIN) as { properties: { tutorial: { enum: string[] } }; additionalProperties: boolean; required: string[] };
    expect(esquema.properties.tutorial.enum).toEqual([...TUTORIALES_ADMIN.filter((t) => !t.oculto).map((t) => t.id), "ninguno"]);
    expect(esquema.additionalProperties).toBe(false);
    expect(esquema.required).toEqual(["tutorial"]);
  });
});

describe("Primeros pasos", () => {
  it("cuenta el avance y celebra al completar el último", () => {
    expect(progresoPrimerosPasos(PRIMEROS_PASOS_ADMIN, [])).toEqual({ hechos: 0, total: 5, porcentaje: 0, completo: false });
    let hechos: string[] = [];
    for (const [i, p] of PRIMEROS_PASOS_ADMIN.entries()) {
      const r = marcarHecho(PRIMEROS_PASOS_ADMIN, hechos, p.tutorial);
      hechos = r.hechos;
      expect(r.celebrar).toBe(i === PRIMEROS_PASOS_ADMIN.length - 1);
    }
    expect(progresoPrimerosPasos(PRIMEROS_PASOS_ADMIN, hechos)).toMatchObject({ porcentaje: 100, completo: true });
    // Repetir o terminar uno que no está en la lista no cambia nada.
    expect(marcarHecho(PRIMEROS_PASOS_ADMIN, hechos, "crear-mesa")).toEqual({ hechos, celebrar: false });
    expect(marcarHecho(PRIMEROS_PASOS_ADMIN, [], "verificar-yape").hechos).toEqual([]);
  });

  it("los ítems de la lista son tutoriales que existen", () => {
    const ids = TUTORIALES_ADMIN.map((t) => t.id);
    for (const p of PRIMEROS_PASOS_ADMIN) expect(ids).toContain(p.tutorial);
    expect(PRIMEROS_PASOS_ADMIN.map((p) => p.texto)).toEqual([
      "Crear mesas", "Generar QR", "Cargar productos", "Registrar stock del día", "Configurar el mostrador",
    ]);
  });

  describe("con localStorage que falla", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("guardar y leer no lanzan errores: el avance sigue en memoria", () => {
      const roto = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("lleno"); } };
      vi.stubGlobal("localStorage", roto);
      const { primerosPasos } = clavesGuia("prueba:roto");
      expect(leerValor(primerosPasos)).toBe("");
      const r = marcarHecho(PRIMEROS_PASOS_ADMIN, leerLista(leerValor(primerosPasos)), "crear-mesa");
      expect(() => guardarValor(primerosPasos, JSON.stringify(r.hechos))).not.toThrow();
      expect(leerLista(leerValor(primerosPasos))).toEqual(["crear-mesa"]);
      expect(progresoPrimerosPasos(PRIMEROS_PASOS_ADMIN, leerLista(leerValor(primerosPasos))).hechos).toBe(1);
    });

    it("una lista guardada rota se toma vacía", () => {
      expect(leerLista("{no es json")).toEqual([]);
      expect(leerLista('{"a":1}')).toEqual([]);
      expect(leerLista('["crear-mesa", 3]')).toEqual(["crear-mesa"]);
    });
  });
});
