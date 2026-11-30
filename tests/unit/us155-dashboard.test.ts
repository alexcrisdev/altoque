import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  armarAlertas, contarMesas, indicePico, masVendidos, menosVendidos, porcentajes, serieDias, serieHoras,
  textoVariacion, variacion,
} from "../../src/features/dashboard/dashboard-logica";
import {
  claveDashboard, consultaPeriodo, diasEntre, etiquetaDashboard, leerPeriodo, MAX_DIAS_RANGO, nombreAnterior,
  periodoCerrado, textoAlcance, type Periodo,
} from "../../src/features/dashboard/periodo-logica";
import {
  claveResumen, datosParaResumen, hayDatos, mensajeResumen, VIGENCIA_HOY_S,
} from "../../src/features/ia/resumen-dashboard/logica";
import { INSTRUCCIONES_RESUMEN } from "../../src/features/ia/resumen-dashboard/instrucciones";
import { REDIRECCIONES_ADMIN } from "../../src/lib/redirecciones-admin";

// 29/11/2026 13:05 en Lima (UTC-5).
const AHORA = Date.parse("2026-11-29T18:05:00Z");
const periodo = (p: Record<string, string>, ahora = AHORA): Periodo => {
  const r = leerPeriodo(p, ahora);
  if (!r.ok) throw new Error(r.error);
  return r.periodo;
};

describe("US-155 · comparación con el período anterior", () => {
  it("▲▼ y % redondeado; verde si sube (o si baja el tiempo de cocina)", () => {
    expect(variacion({ actual: 120, anterior: 100 })).toEqual({ estado: "sube", pct: 20, bueno: true });
    expect(variacion({ actual: 80, anterior: 100 })).toEqual({ estado: "baja", pct: 20, bueno: false });
    expect(variacion({ actual: 12, anterior: 15 }, true)).toEqual({ estado: "baja", pct: 20, bueno: true });
    expect(variacion({ actual: 18, anterior: 15 }, true)).toEqual({ estado: "sube", pct: 20, bueno: false });
    expect(variacion({ actual: 100, anterior: 100 })).toEqual({ estado: "igual", pct: 0 });
  });

  it("sin datos del período anterior (o en 0): «sin comparación»", () => {
    expect(variacion({ actual: 50, anterior: null }).estado).toBe("sin-comparacion");
    expect(variacion({ actual: 50, anterior: 0 }).estado).toBe("sin-comparacion");
    expect(variacion({ actual: null, anterior: 50 }).estado).toBe("sin-comparacion");
    expect(textoVariacion(variacion({ actual: 50, anterior: 0 }), "ayer")).toBe("Sin comparación");
    expect(textoVariacion(variacion({ actual: 130, anterior: 100 }), "ayer")).toBe("▲ 30 % vs. ayer");
    expect(textoVariacion(variacion({ actual: 70, anterior: 100 }), "los 7 días previos")).toBe("▼ 30 % vs. los 7 días previos");
  });
});

describe("US-155 · período en hora de Lima", () => {
  it("sin nada en la URL es Hoy, con corte a la hora actual y comparado con ayer a la misma hora", () => {
    const p = periodo({});
    expect(p).toMatchObject({ tipo: "hoy", desde: "2026-11-29", hasta: "2026-11-29", anterior: { desde: "2026-11-28", hasta: "2026-11-28" }, cerrado: false });
    expect(p.corte).toEqual({ actualUtc: "2026-11-29T18:05:00.000Z", anteriorUtc: "2026-11-28T18:05:00.000Z", hora: "13:05" });
    expect(textoAlcance(p)).toMatch(/^Hoy hasta las 13:05/);
    expect(nombreAnterior(p)).toBe("ayer");
  });

  it("de noche en Lima ya es otro día en UTC: igual usa la fecha de Lima", () => {
    const p = periodo({}, Date.parse("2026-11-30T03:30:00Z")); // 29/11 22:30 en Lima
    expect(p.hoy).toBe("2026-11-29");
  });

  it("7 y 30 días son días completos que terminan ayer, comparados con los mismos días previos", () => {
    expect(periodo({ periodo: "7d" })).toMatchObject({ desde: "2026-11-22", hasta: "2026-11-28", dias: 7, cerrado: true, anterior: { desde: "2026-11-15", hasta: "2026-11-21" } });
    expect(periodo({ periodo: "30d" })).toMatchObject({ desde: "2026-10-30", hasta: "2026-11-28", dias: 30, anterior: { desde: "2026-09-30", hasta: "2026-10-29" } });
  });

  it("fechas elegidas: máximo 90 días, sin pasar de hoy y con el período anterior del mismo largo", () => {
    const p = periodo({ desde: "2026-11-01", hasta: "2026-11-10" });
    expect(p).toMatchObject({ tipo: "rango", dias: 10, cerrado: true, anterior: { desde: "2026-10-22", hasta: "2026-10-31" } });
    expect(periodo({ desde: "2026-11-20", hasta: "2026-11-29" }).cerrado).toBe(false); // incluye hoy
    expect(diasEntre("2026-09-01", "2026-11-29")).toBe(MAX_DIAS_RANGO);
    expect(leerPeriodo({ desde: "2026-09-01", hasta: "2026-11-29" }, AHORA).ok).toBe(true);
    const largo = leerPeriodo({ desde: "2026-08-31", hasta: "2026-11-29" }, AHORA);
    expect(largo.ok === false && largo.error).toMatch(/90 días/);
    const futuro = leerPeriodo({ desde: "2026-11-28", hasta: "2026-11-30" }, AHORA);
    expect(futuro.ok === false && futuro.error).toMatch(/posterior a hoy/);
    expect(leerPeriodo({ desde: "2026-11-10", hasta: "2026-11-01" }, AHORA).ok).toBe(false);
    expect(leerPeriodo({ desde: "2026-02-30", hasta: "2026-03-01" }, AHORA).ok).toBe(false);
    expect(leerPeriodo({ desde: ["2026-11-01", "2026-11-02"], hasta: "2026-11-03" }, AHORA).ok).toBe(false);
  });

  it("el período va en la URL para compartirlo y volver", () => {
    expect(consultaPeriodo(periodo({}))).toBe("");
    expect(consultaPeriodo(periodo({ periodo: "7d" }))).toBe("?periodo=7d");
    expect(consultaPeriodo(periodo({ desde: "2026-11-01", hasta: "2026-11-10" }))).toBe("?desde=2026-11-01&hasta=2026-11-10");
  });
});

describe("US-155 · gráfico con el pico", () => {
  it("por hora: de 8 a 22 (o más si hubo ventas fuera) y el pico es la barra más alta", () => {
    const horas = Array.from({ length: 24 }, () => 0);
    horas[13] = 32000; horas[20] = 15000; horas[23] = 500;
    const s = serieHoras(horas);
    expect(s.puntos[0].etiqueta).toBe("8");
    expect(s.puntos.at(-1)!.etiqueta).toBe("23");
    const pico = indicePico(s.puntos)!;
    expect(s.puntos[pico]).toEqual({ etiqueta: "13", detalle: "13:00 a 14:00", valor: 32000 });
  });

  it("por día en hora de Lima, con los días sin venta en 0; sin ventas no hay pico", () => {
    const s = serieDias([
      { confirmed_at: "2026-11-23T04:30:00Z", amount: "10.00", status: "CONFIRMED" }, // 22/11 23:30 en Lima
      { confirmed_at: "2026-11-24T15:00:00Z", amount: 25, status: "CONFIRMED" },
      { confirmed_at: "2026-11-24T16:00:00Z", amount: 99, status: "PENDING" },
    ], "2026-11-22", "2026-11-24");
    expect(s.puntos.map((p) => p.valor)).toEqual([1000, 0, 2500]);
    expect(s.puntos[2].detalle).toBe("mar 24 nov");
    expect(indicePico(s.puntos)).toBe(2);
    expect(indicePico(serieDias([], "2026-11-22", "2026-11-24").puntos)).toBeNull();
  });
});

describe("US-155 · platos, pagos, alertas y mesas", () => {
  const vendidos = [
    { productId: "a", nombre: "Ceviche", unidades: 30 },
    { productId: "b", nombre: "Lomo", unidades: 12 },
    { productId: "x", nombre: "Plato inactivo", unidades: 1 },
  ];
  it("top 5 de lo vendido y los 5 menos vendidos solo entre productos activos (incluye 0 u.)", () => {
    expect(masVendidos(vendidos).map((p) => p.nombre)).toEqual(["Ceviche", "Lomo", "Plato inactivo"]);
    const activos = [{ id: "a", nombre: "Ceviche" }, { id: "b", nombre: "Lomo" }, { id: "c", nombre: "Arroz con pato" }];
    expect(menosVendidos(activos, vendidos)).toEqual([
      { nombre: "Arroz con pato", unidades: 0 }, { nombre: "Lomo", unidades: 12 }, { nombre: "Ceviche", unidades: 30 },
    ]);
  });

  it("porcentajes de cada método de pago", () => {
    expect(porcentajes({ CASH: 5000, YAPE: 3000, CARD: 2000 })).toEqual({ CASH: 50, YAPE: 30, CARD: 20 });
    expect(porcentajes({ CASH: 0, YAPE: 0, CARD: 0 })).toEqual({ CASH: 0, YAPE: 0, CARD: 0 });
  });

  it("alertas de hoy y conteo de mesas en vivo", () => {
    const alertas = armarAlertas({ agotados: ["Ceviche"], stockBajo: [{ nombre: "Lomo", quedan: 2 }], demorados: 1, yapePorVerificar: 2, esperandoPago: 0 });
    expect(alertas.map((a) => a.texto)).toEqual([
      "2 Yape por verificar en caja", "1 pedido demorado (más de 20 min en cocina)", "Agotado: Ceviche", "Stock bajo: Lomo (quedan 2)",
    ]);
    expect(contarMesas([{ estado: "LIBRE" }, { estado: "OCUPADA" }, { estado: "LIBRE" }])).toEqual({ LIBRE: 2, OCUPADA: 1, ESPERA_PAGO: 0 });
  });
});

describe("US-155 · resumen de IA", () => {
  const datos = {
    ventas: { actual: 125050, anterior: 100000 },
    pedidos: { actual: 40, anterior: 40 },
    ticket: { actual: 3126, anterior: null },
    satisfaccion: { actual: null, anterior: 4.5 },
    cocinaMin: { actual: 12, anterior: 15 },
    serie: serieHoras(Object.assign(Array.from({ length: 24 }, () => 0), { 13: 50000 })),
    top: [{ nombre: "Ceviche", unidades: 30 }],
    menos: [{ nombre: "Arroz con pato", unidades: 0 }],
    metodos: { CASH: 50000, YAPE: 50000, CARD: 25050 },
    enVivo: { alertas: [{ texto: "2 Yape por verificar en caja" }] },
  };

  it("manda solo números ya calculados; lo que falta no va (Claude no lo menciona)", () => {
    const r = datosParaResumen(periodo({}), datos);
    expect(r).toEqual({
      periodo: "hoy hasta las 13:05",
      comparado_con: "ayer hasta las 13:05",
      ventas: { actual: "S/ 1250.50", anterior: "S/ 1000.00", variacion_pct: 25 },
      pedidos: { actual: 40, anterior: 40, variacion_pct: 0 },
      ticket_promedio: { actual: "S/ 31.26" },
      tiempo_cocina_min: { actual: 12, anterior: 15, variacion_pct: -20 },
      hora_pico: { cuando: "13:00 a 14:00", ventas: "S/ 500.00" },
      mas_vendidos: [{ plato: "Ceviche", unidades: 30 }],
      menos_vendidos: [{ plato: "Arroz con pato", unidades: 0 }],
      pagos: { efectivo: "S/ 500.00 (40 %)", yape: "S/ 500.00 (40 %)", tarjeta: "S/ 250.50 (20 %)" },
      alertas: ["2 Yape por verificar en caja"],
    });
    expect(r).not.toHaveProperty("satisfaccion_estrellas");
  });

  it("el mensaje lleva los datos y nada personal; las instrucciones son fijas y prohíben inventar", () => {
    const mensaje = mensajeResumen(datosParaResumen(periodo({ periodo: "7d" }), { ...datos, enVivo: null, serie: serieDias([], "2026-11-22", "2026-11-28") }));
    expect(mensaje).toContain('"periodo":"del 22 nov al 28 nov"');
    expect(mensaje).toContain('"comparado_con":"los 7 días previos"');
    expect(mensaje).not.toMatch(/@|\b9\d{8}\b|Mesa \d|cliente|mesero/i);
    expect(INSTRUCCIONES_RESUMEN).toMatch(/Nunca inventes/);
    expect(INSTRUCCIONES_RESUMEN).toMatch(/3 o 4 frases/);
    expect(INSTRUCCIONES_RESUMEN).not.toMatch(/\d{4}-\d{2}-\d{2}|S\/ \d/); // sin datos: van en el mensaje (caché)
  });

  it("sin ventas confirmadas no se llama a Claude", () => {
    expect(hayDatos({ ventas: { actual: 0, anterior: 100 } })).toBe(false);
    expect(hayDatos({ ventas: { actual: null, anterior: null } })).toBe(false);
    expect(hayDatos(datos)).toBe(true);
  });

  it("clave de caché por restaurante y período: Hoy 30 min, cerrado una sola vez", () => {
    const hoy = claveResumen("rest-1", periodo({}));
    expect(hoy).toEqual({ partes: ["resumen-dashboard", "rest-1", "hoy:2026-11-29"], etiqueta: "resumen-dashboard:rest-1:hoy:2026-11-29", vigencia: VIGENCIA_HOY_S });
    expect(VIGENCIA_HOY_S).toBe(1800);
    expect(claveResumen("rest-2", periodo({})).etiqueta).not.toBe(hoy.etiqueta);
    expect(claveResumen("rest-1", periodo({ periodo: "7d" }))).toMatchObject({ partes: ["resumen-dashboard", "rest-1", "2026-11-22:2026-11-28"], vigencia: false });
    expect(claveResumen("rest-1", periodo({ desde: "2026-11-20", hasta: "2026-11-29" }))).toMatchObject({ partes: ["resumen-dashboard", "rest-1", "2026-11-20:2026-11-29:abierto"], vigencia: 1800 });
    // Los números NO son parte de la clave (en Hoy cambian a cada rato).
    expect(JSON.stringify(hoy)).not.toContain("125050");
  });

  it("el resumen se guarda con unstable_cache (sin migración) y la clave no incluye los números", () => {
    const codigo = readFileSync("src/features/ia/resumen-dashboard/resumen.ts", "utf8");
    expect(codigo).toMatch(/unstable_cache\(/);
    expect(codigo).toMatch(/esfuerzo: "low"/);
    expect(codigo).toMatch(/maxTokens: MAX_TOKENS_RESUMEN/);
    expect(codigo).toMatch(/pensar: false/); // sin razonamiento interno: el tope es para el texto
    expect(codigo).toMatch(/tags: \[etiqueta\]/);
  });
});

describe("US-155 · rutas", () => {
  it("/admin/reportes redirige al Dashboard (los parámetros de la URL pasan solos)", () => {
    expect(REDIRECCIONES_ADMIN).toContainEqual({ source: "/admin/reportes", destination: "/admin", permanent: false });
  });

  it("el Dashboard no tiene pestañas internas ni tarjeta de predicción, y mantiene el CSV", () => {
    const pagina = readFileSync("src/app/admin/page.tsx", "utf8");
    expect(pagina).not.toMatch(/ReportesSecciones|TarjetaPrediccion|role="tablist"/);
    expect(pagina).toContain("/api/admin/reportes/ventas?desde=");
  });

  it("el resumen tiene key por período: al cambiar muestra «Preparando el resumen…» sin frenar el resto", () => {
    // Personalizable: el resumen es una tarjeta más (src/features/dashboard/vista/tarjetas-dashboard.tsx).
    const tarjetas = readFileSync("src/features/dashboard/vista/tarjetas-dashboard.tsx", "utf8");
    expect(tarjetas).toMatch(/<Suspense key=\{`\$\{periodo\.tipo\}:\$\{periodo\.desde\}:\$\{periodo\.hasta\}`\}\s*fallback=\{<MarcoResumen>[\s\S]*?Preparando el resumen…/);
  });

  it("las funciones de Vercel corren en São Paulo (gru1), junto a Supabase (sa-east-1)", () => {
    expect(JSON.parse(readFileSync("vercel.json", "utf8"))).toEqual({ regions: ["gru1"] });
  });
});

describe("US-155 · datos guardados de períodos cerrados", () => {
  it("solo se guardan 7 días, 30 días y fechas pasadas; Hoy y las fechas con hoy siguen en vivo", () => {
    expect(claveDashboard("rest-1", periodo({}))).toBeNull();
    expect(claveDashboard("rest-1", periodo({ desde: "2026-11-20", hasta: "2026-11-29" }))).toBeNull();
    expect(claveDashboard("rest-1", periodo({ periodo: "7d" }))).toEqual({
      restauranteId: "rest-1", tipo: "7d", desde: "2026-11-22", hasta: "2026-11-28", etiqueta: "dashboard:rest-1",
    });
    expect(claveDashboard("rest-1", periodo({ periodo: "30d" }))).toMatchObject({ tipo: "30d", desde: "2026-10-30", hasta: "2026-11-28" });
    expect(claveDashboard("rest-1", periodo({ desde: "2026-11-01", hasta: "2026-11-10" }))).toMatchObject({ tipo: "rango", desde: "2026-11-01", hasta: "2026-11-10" });
  });

  it("la clave es por restaurante y rango, y la etiqueta borra todo lo guardado del restaurante", () => {
    const a = claveDashboard("rest-1", periodo({ periodo: "7d" }))!;
    const b = claveDashboard("rest-2", periodo({ periodo: "7d" }))!;
    expect(a.restauranteId).not.toBe(b.restauranteId);
    expect(a.etiqueta).toBe(etiquetaDashboard("rest-1"));
    expect(b.etiqueta).toBe("dashboard:rest-2");
    // El día siguiente, «7 días» es otro rango (otra clave): no se mezclan.
    const manana = claveDashboard("rest-1", periodo({ periodo: "7d" }, AHORA + 86_400_000))!;
    expect([manana.desde, manana.hasta]).toEqual(["2026-11-23", "2026-11-29"]);
  });

  it("el período rehecho desde la clave es el mismo que ve la pantalla (mismo anterior)", () => {
    for (const p of [periodo({ periodo: "7d" }), periodo({ periodo: "30d" }), periodo({ desde: "2026-11-01", hasta: "2026-11-10" })]) {
      const clave = claveDashboard("rest-1", p)!;
      const rehecho = periodoCerrado(clave.tipo, clave.desde, clave.hasta);
      expect({ ...rehecho, hoy: p.hoy }).toEqual(p);
    }
  });

  it("la caché es «use cache: remote» (compartida entre instancias) con cacheLife de horas y la etiqueta del restaurante; cancelar o devolver la borra", () => {
    const guardado = readFileSync("src/features/dashboard/dashboard-guardado.ts", "utf8");
    // «remote»: en Vercel la memoria de cada instancia casi nunca acierta y no se borraría en todas.
    expect(guardado.match(/"use cache: remote";\s*cacheLife\("hours"\);\s*cacheTag\(etiquetaDashboard\(restauranteId\)\);/g)).toHaveLength(2);
    expect(guardado).not.toMatch(/"use cache";/);
    expect(guardado).toMatch(/SEGURIDAD: solo se llama con el restaurante validado por requerirPanel/);
    expect(readFileSync("src/features/pedidos/estado-actions.ts", "utf8")).toMatch(/nuevoEstado === "CANCELLED"[\s\S]*updateTag\(etiquetaDashboard\(id\)\)/);
    expect(readFileSync("src/features/pago-cierre/devoluciones-actions.ts", "utf8")).toMatch(/updateTag\(etiquetaDashboard\(id\)\)/);
  });
});
