import { describe, expect, it } from "vitest";
import {
  COMPLETO, consultasNecesarias, IDS_TARJETAS, normalizarTarjetas, tarjetasVisibles, TARJETAS, validarTarjetas, vista,
  vistaDe, VISTAS_RAPIDAS,
} from "../../src/features/dashboard/tarjetas";
import { combinarPartes } from "../../src/features/dashboard/dashboard-partes";
import type { DatosDashboard } from "../../src/features/dashboard/dashboard";
import {
  ESQUEMA_TABLERO, instruccionesTablero, leerPropuesta, mensajeTablero, modoTablero, propuestaPorClaves, textoPropuesta,
} from "../../src/features/ia/tablero/logica";
import { AVISO_TARJETA_OCULTA, mensajePerdido, selectorOculto } from "../../src/components/toqui/tutorial/logica";
import { TUTORIALES_ADMIN } from "../../src/features/ia/tutoriales-admin/tutoriales";

describe("US-155 · catálogo de tarjetas", () => {
  it("ids estables en minúsculas, sin repetidos, con nombre y descripción", () => {
    expect(new Set(IDS_TARJETAS).size).toBe(IDS_TARJETAS.length);
    for (const t of TARJETAS) {
      expect(t.id).toMatch(/^[a-z0-9-]{1,40}$/);
      expect(t.nombre.length).toBeGreaterThan(2);
      expect(t.descripcion.length).toBeGreaterThan(5);
    }
    expect(TARJETAS.filter((t) => t.soloHoy).map((t) => t.id)).toEqual(["alertas", "mesas-vivo", "actividad"]);
    expect(TARJETAS.filter((t) => t.cifra).map((t) => t.id)).toEqual(["ventas", "pedidos", "ticket", "satisfaccion", "tiempo-cocina"]);
  });

  it("al guardar: solo ids del catálogo, sin repetidos, de 1 al total", () => {
    expect(validarTarjetas(["ventas", "grafico"])).toEqual({ ok: true, tarjetas: ["ventas", "grafico"] });
    expect(validarTarjetas(["ventas", "inventada"]).ok).toBe(false);
    expect(validarTarjetas(["ventas", "ventas"]).ok).toBe(false);
    expect(validarTarjetas([]).ok).toBe(false);
    expect(validarTarjetas("ventas").ok).toBe(false);
    expect(validarTarjetas([...IDS_TARJETAS, "otra"]).ok).toBe(false);
    expect(validarTarjetas([...IDS_TARJETAS]).ok).toBe(true);
  });

  it("al leer: ids desconocidos se ignoran, sin repetidos; vacío o nada = «Completo»", () => {
    expect(normalizarTarjetas(["grafico", "vieja-tarjeta", "grafico", "top"])).toEqual(["grafico", "top"]);
    expect(normalizarTarjetas(["vieja-tarjeta"])).toEqual([...COMPLETO]);
    expect(normalizarTarjetas(null)).toEqual([...COMPLETO]);
    expect(normalizarTarjetas(undefined)).toEqual([...COMPLETO]);
  });

  it("vistas rápidas como pidió Alexander", () => {
    expect(VISTAS_RAPIDAS.map((v) => v.nombre)).toEqual(["Completo", "Ventas", "Cocina", "Clientes"]);
    expect(vista("ventas")).toEqual(["resumen-ia", "ventas", "pedidos", "ticket", "grafico", "top", "menos-vendidos", "metodos-pago"]);
    expect(vista("cocina")).toEqual(["tiempo-cocina", "tiempos-etapa", "alertas", "mesas-vivo"]);
    expect(vista("clientes")).toEqual(["satisfaccion", "resumen-ia", "mapa-calor"]);
    expect(vistaDe(vista("cocina"))).toBe("cocina");
    expect(vistaDe(["ventas"])).toBeNull();
  });

  it("las tarjetas «solo Hoy» no se ven en 7/30 días o fechas", () => {
    expect(tarjetasVisibles(vista("cocina"), "hoy")).toEqual(["tiempo-cocina", "tiempos-etapa", "alertas", "mesas-vivo"]);
    expect(tarjetasVisibles(vista("cocina"), "7d")).toEqual(["tiempo-cocina", "tiempos-etapa"]);
    expect(tarjetasVisibles(["actividad", "ventas"], "rango")).toEqual(["ventas"]);
  });

  it("solo se consulta lo de las tarjetas visibles (sin resumen de IA no se llama a Claude)", () => {
    expect([...consultasNecesarias(["mapa-calor", "como-se-calculan"])]).toEqual([]);
    expect([...consultasNecesarias(["satisfaccion"])]).toEqual(["satisfaccion"]);
    expect([...consultasNecesarias(["tiempo-cocina", "tiempos-etapa"])]).toEqual(["cocina"]);
    expect([...consultasNecesarias(["resumen-ia"])].sort()).toEqual(["pedidos", "platos", "ventas"]);
    expect([...consultasNecesarias(COMPLETO)].sort()).toEqual(["cocina", "pedidos", "platos", "satisfaccion", "ventas", "vivo"]);
    expect([...consultasNecesarias(tarjetasVisibles(vista("cocina"), "30d"))]).toEqual(["cocina"]); // sin «vivo»
  });

  it("junta los grupos guardados por separado copiando solo los campos de cada grupo", () => {
    const vacio = {
      ventas: { actual: null, anterior: null }, pedidos: { actual: null, anterior: null }, ticket: { actual: null, anterior: null },
      satisfaccion: { actual: null, anterior: null }, cocinaMin: { actual: null, anterior: null },
      serie: { tipo: "dia", puntos: [] }, top: [], menos: [], metodos: null, tiempos: null, enVivo: null, fallas: [],
    } as DatosDashboard;
    const ventas = { ...vacio, ventas: { actual: 1000, anterior: 800 }, pedidos: { actual: 99, anterior: 99 } }; // pedidos NO es del grupo ventas
    const platos = { ...vacio, top: [{ nombre: "Ceviche", unidades: 3 }] };
    const r = combinarPartes(vacio, [{ grupo: "ventas", datos: ventas }, { grupo: "platos", datos: platos }]);
    expect(r.ventas).toEqual({ actual: 1000, anterior: 800 });
    expect(r.pedidos).toEqual({ actual: null, anterior: null });
    expect(r.top).toEqual([{ nombre: "Ceviche", unidades: 3 }]);
  });
});

describe("US-155 · Toqui arma el tablero", () => {
  const actuales = [...COMPLETO];

  it("reconoce el pedido (y deja las preguntas «¿cómo…?» para el tutorial)", () => {
    expect(modoTablero("muéstrame solo ventas y cocina")).toBe("armar");
    expect(modoTablero("Quita el mapa de calor")).toBe("quitar");
    expect(modoTablero("arma mi dashboard para ver la cocina")).toBe("armar");
    expect(modoTablero("agrega el mapa de calor a mi tablero")).toBe("agregar");
    expect(modoTablero("¿cómo personalizo mi dashboard?")).toBeNull();
    expect(modoTablero("¿cuánto vendí hoy?")).toBeNull();
    expect(modoTablero("muéstrame las ventas de hoy")).toBeNull(); // es una pregunta de métricas
  });

  it("propone por palabras clave: vistas, quitar y agregar", () => {
    expect(propuestaPorClaves("muéstrame solo ventas y cocina", actuales)).toEqual([...new Set([...vista("ventas"), ...vista("cocina")])]);
    expect(propuestaPorClaves("arma mi dashboard para ver la cocina", actuales)).toEqual([...vista("cocina")]);
    expect(propuestaPorClaves("quita el mapa de calor", actuales)).toEqual(COMPLETO.filter((id) => id !== "mapa-calor"));
    expect(propuestaPorClaves("agrega el mapa de calor al dashboard", ["ventas"])).toEqual(["ventas", "mapa-calor"]);
    expect(propuestaPorClaves("muéstrame solo el tiempo de cocina en el tablero", actuales)).toEqual(["tiempo-cocina"]);
    expect(propuestaPorClaves("arma mi dashboard para lo que más importa", actuales)).toBeNull(); // → Claude
  });

  it("Claude solo puede devolver ids del catálogo (enum); los de afuera se descartan", () => {
    expect(ESQUEMA_TABLERO.properties.tarjetas.items.enum).toEqual([...IDS_TARJETAS]);
    expect(leerPropuesta('{"tarjetas":["ventas","inventada","ventas","grafico"],"motivo":"Para vender más."}'))
      .toEqual({ tarjetas: ["ventas", "grafico"], motivo: "Para vender más." });
    expect(leerPropuesta('{"tarjetas":["inventada"],"motivo":"x"}')).toBeNull();
    expect(leerPropuesta("no es json")).toBeNull();
  });

  it("a Claude solo le van ids y nombres de tarjetas (sin datos del restaurante)", () => {
    const instrucciones = instruccionesTablero();
    for (const id of IDS_TARJETAS) expect(instrucciones).toContain(`- ${id}:`);
    expect(instrucciones).not.toMatch(/S\/ \d|@|\d{4}-\d{2}-\d{2}/);
    expect(mensajeTablero("quiero ver la cocina", ["ventas", "top"])).toBe("Tarjetas actuales: ventas, top\nPedido: quiero ver la cocina");
    expect(textoPropuesta(["ventas", "pedidos", "grafico", "tiempo-cocina"])).toBe("Te propongo: Ventas, Pedidos, Gráfico de ventas, Tiempo de cocina. ¿Lo aplico?");
  });
});

describe("US-155 · tutoriales y tarjetas ocultas", () => {
  it("si un tutorial busca una tarjeta oculta, avisa en vez de trabarse", () => {
    expect(selectorOculto("grafico")).toBe('[data-tour-oculto="grafico"]');
    expect(selectorOculto(undefined)).toBeNull();
    expect(mensajePerdido(undefined, true)).toBe(AVISO_TARJETA_OCULTA);
    expect(AVISO_TARJETA_OCULTA).toBe("Esta tarjeta está oculta: actívala en ⚙ Personalizar.");
    expect(mensajePerdido({ siFalta: "Texto propio." }, true)).toBe("Texto propio.");
    expect(mensajePerdido(undefined, false)).toMatch(/No encuentro este elemento/);
  });

  it("hay un tutorial «Personalizar mi dashboard»", () => {
    const t = TUTORIALES_ADMIN.find((x) => x.id === "personalizar-dashboard");
    expect(t).toMatchObject({ grupo: "Dashboard", ruta: "/admin" });
    expect(t?.pasos.map((p) => p.objetivo)).toEqual(["personalizar", "vistas-rapidas", "lista-tarjetas", "guardar-tarjetas"]);
  });
});
