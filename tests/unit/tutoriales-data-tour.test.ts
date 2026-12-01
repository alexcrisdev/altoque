import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AYUDAS_ADMIN } from "../../src/features/ia/tutoriales-admin/ayudas";
import { TUTORIALES_ADMIN } from "../../src/features/ia/tutoriales-admin/tutoriales";

// US-154: Toqui nunca resalta un botón que no existe. Cada data-tour de los tutoriales y cada
// data-ayuda de la lupa tiene que estar escrito en el código de las pantallas.

function archivos(carpeta: string): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    return statSync(ruta).isDirectory() ? archivos(ruta) : ruta.endsWith(".tsx") ? [ruta] : [];
  });
}

const CODIGO = ["src/app", "src/features", "src/components"].flatMap(archivos).map((f) => readFileSync(f, "utf8")).join("\n");
// data-tour="x", data-tour={… ? "x" : …} o tour("x") (formulario de producto nuevo).
const marcados = new Set(
  [...CODIGO.matchAll(/data-tour=(?:"([a-z0-9-]+)"|\{[^}]*?"([a-z0-9-]+)"[^}]*\})|tour\("([a-z0-9-]+)"\)/g)].map((m) => m[1] ?? m[2] ?? m[3]),
);
const conAyuda = new Set([...CODIGO.matchAll(/data-ayuda=(?:"([a-z0-9-]+)"|\{[^}]*?"([a-z0-9-]+)"[^}]*\})/g)].map((m) => m[1] ?? m[2]));
// US-155: el Dashboard (/admin) también es una pantalla del admin (tutorial «Personalizar mi dashboard»).
const RUTAS_ADMIN = new Set(["/admin", ...readdirSync("src/app/admin").filter((n) => statSync(join("src/app/admin", n)).isDirectory()).map((n) => `/admin/${n}`)]);

describe("tutoriales del admin", () => {
  it("tienen ids únicos y al menos los 5 de la historia", () => {
    const ids = TUTORIALES_ADMIN.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["crear-mesa", "generar-qr", "crear-producto", "stock-del-dia", "verificar-yape"]) expect(ids).toContain(id);
  });

  for (const tutorial of TUTORIALES_ADMIN) {
    it(`«${tutorial.nombre}»: cada data-tour existe en el código`, () => {
      const objetivos = [...tutorial.pasos.map((p) => p.objetivo), tutorial.anclaFinal].filter((o): o is string => !!o);
      for (const objetivo of objetivos) expect(marcados, `falta data-tour="${objetivo}"`).toContain(objetivo);
      for (const paso of tutorial.pasos) {
        if (paso.avanza.tipo === "aparece" || (paso.avanza.tipo === "tocar" && paso.avanza.selector)) {
          const selector = "selector" in paso.avanza ? paso.avanza.selector! : "";
          const objetivo = /data-tour="([a-z0-9-]+)"/.exec(selector)?.[1];
          if (objetivo) expect(marcados).toContain(objetivo);
        }
      }
    });

    if (!tutorial.oculto) {
      it(`«${tutorial.nombre}»: tiene descripción con ejemplos para que Claude lo reconozca`, () => {
        expect(tutorial.descripcion).toMatch(/Ej\.: «.+».*«.+»/);
      });
    }

    it(`«${tutorial.nombre}»: empieza en una pantalla del admin y nunca deja un paso sin texto`, () => {
      expect(RUTAS_ADMIN).toContain(tutorial.ruta.split("?")[0]);
      for (const paso of tutorial.pasos) {
        expect(paso.texto.trim().length).toBeGreaterThan(5);
        if (paso.ruta) expect(paso.ruta.startsWith("/admin")).toBe(true);
      }
    });
  }
});

describe("modo «¿Qué es esto?»", () => {
  it("explica al menos 10 elementos y cada uno está marcado con data-ayuda", () => {
    const claves = Object.keys(AYUDAS_ADMIN);
    expect(claves.length).toBeGreaterThanOrEqual(10);
    for (const clave of claves) expect(conAyuda, `falta data-ayuda="${clave}"`).toContain(clave);
  });
});
