// US-155 (Dashboard personalizable): catálogo FIJO de tarjetas, vistas rápidas y reglas puras
// (qué se ve, qué se consulta). Sin base ni "@/": lo importan las pruebas, Toqui y la pantalla.
// Los ids son estables: se guardan en dashboard_preferences.cards. Si se quita uno de aquí, las
// filas viejas lo ignoran al leer (normalizarTarjetas).
import type { TipoPeriodo } from "./periodo-logica";

/** Grupos de consultas de obtenerDashboard. Cada tarjeta dice cuáles necesita. */
export type GrupoConsulta = "ventas" | "pedidos" | "cocina" | "satisfaccion" | "platos" | "vivo";

export type Tarjeta = {
  id: string;
  nombre: string;
  descripcion: string;
  soloHoy: boolean;
  /** Las 5 cifras van juntas en una fila compacta. */
  cifra: boolean;
  consultas: readonly GrupoConsulta[];
  /** Palabras con las que el dueño la nombra (para Toqui, sin tildes). */
  sinonimos: readonly string[];
};

export const TARJETAS = [
  { id: "resumen-ia", nombre: "Resumen de IA", descripcion: "Toqui explica tus números en 3 o 4 frases.", soloHoy: false, cifra: false,
    consultas: ["ventas", "pedidos", "platos"], sinonimos: ["resumen", "resumen de ia", "explicacion"] },
  { id: "ventas", nombre: "Ventas", descripcion: "Lo cobrado en el período, con ▲▼.", soloHoy: false, cifra: true,
    consultas: ["ventas"], sinonimos: ["venta", "ventas", "lo vendido", "ingresos"] },
  { id: "pedidos", nombre: "Pedidos", descripcion: "Cuántos pedidos recibiste.", soloHoy: false, cifra: true,
    consultas: ["pedidos"], sinonimos: ["pedidos", "cantidad de pedidos"] },
  { id: "ticket", nombre: "Ticket promedio", descripcion: "Cuánto se pagó en promedio por cuenta.", soloHoy: false, cifra: true,
    consultas: ["ventas"], sinonimos: ["ticket", "ticket promedio", "promedio por cuenta"] },
  { id: "satisfaccion", nombre: "Satisfacción", descripcion: "Estrellas que dejaron tus clientes.", soloHoy: false, cifra: true,
    consultas: ["satisfaccion"], sinonimos: ["satisfaccion", "estrellas", "calificacion", "opiniones"] },
  { id: "tiempo-cocina", nombre: "Tiempo de cocina", descripcion: "Cuánto tarda la cocina por pedido.", soloHoy: false, cifra: true,
    consultas: ["cocina"], sinonimos: ["tiempo de cocina", "demora", "rapidez de cocina"] },
  { id: "grafico", nombre: "Gráfico de ventas", descripcion: "Ventas por hora o por día, con el pico.", soloHoy: false, cifra: false,
    consultas: ["ventas"], sinonimos: ["grafico", "ventas por hora", "ventas por dia", "pico", "hora pico"] },
  { id: "top", nombre: "Top 5 más vendidos", descripcion: "Los platos que más salen.", soloHoy: false, cifra: false,
    consultas: ["platos"], sinonimos: ["top", "mas vendidos", "top 5", "platos estrella"] },
  { id: "menos-vendidos", nombre: "Los 5 menos vendidos", descripcion: "Los platos activos que menos salen.", soloHoy: false, cifra: false,
    consultas: ["platos"], sinonimos: ["menos vendidos", "lo que menos se vende", "platos flojos"] },
  { id: "metodos-pago", nombre: "Métodos de pago", descripcion: "Efectivo, Yape y tarjeta.", soloHoy: false, cifra: false,
    consultas: ["ventas"], sinonimos: ["metodos de pago", "pagos", "yape", "efectivo", "tarjeta"] },
  { id: "alertas", nombre: "Alertas", descripcion: "Yape por verificar, pedidos demorados y agotados.", soloHoy: true, cifra: false,
    consultas: ["vivo"], sinonimos: ["alertas", "pedidos demorados", "agotados", "demorados"] },
  { id: "mesas-vivo", nombre: "Mesas en vivo", descripcion: "Mesas libres, ocupadas o esperando pago.", soloHoy: true, cifra: false,
    consultas: ["vivo"], sinonimos: ["mesas", "mesas en vivo"] },
  { id: "mapa-calor", nombre: "Mapa de calor", descripcion: "Qué días y horas tienes más pedidos.", soloHoy: false, cifra: false,
    consultas: [], sinonimos: ["mapa de calor", "mapa", "horas de mas pedidos"] },
  { id: "tiempos-etapa", nombre: "Tiempos de cocina por etapa", descripcion: "Mediana y P90 por etapa y por plato.", soloHoy: false, cifra: false,
    consultas: ["cocina"], sinonimos: ["tiempos por etapa", "etapas", "p90"] },
  { id: "actividad", nombre: "Actividad y tiempos de hoy", descripcion: "Quién hizo qué durante el día.", soloHoy: true, cifra: false,
    consultas: [], sinonimos: ["actividad", "registro de actividad"] },
  { id: "como-se-calculan", nombre: "¿Cómo se calculan?", descripcion: "Cómo se calcula cada número.", soloHoy: false, cifra: false,
    consultas: [], sinonimos: ["como se calculan", "explicacion de los numeros"] },
] as const satisfies readonly Tarjeta[];

export type IdTarjeta = (typeof TARJETAS)[number]["id"];
export const IDS_TARJETAS: readonly IdTarjeta[] = TARJETAS.map((t) => t.id);
const POR_ID = new Map<string, Tarjeta>(TARJETAS.map((t) => [t.id, t]));
export const tarjeta = (id: IdTarjeta): Tarjeta => POR_ID.get(id)!;
export const esIdTarjeta = (valor: unknown): valor is IdTarjeta => typeof valor === "string" && POR_ID.has(valor);

// ── Vistas rápidas ─────────────────────────────────────────────────────────────────────

export type IdVista = "completo" | "ventas" | "cocina" | "clientes";
export const VISTAS_RAPIDAS: readonly { id: IdVista; nombre: string; tarjetas: readonly IdTarjeta[] }[] = [
  { id: "completo", nombre: "Completo", tarjetas: IDS_TARJETAS },
  { id: "ventas", nombre: "Ventas", tarjetas: ["resumen-ia", "ventas", "pedidos", "ticket", "grafico", "top", "menos-vendidos", "metodos-pago"] },
  { id: "cocina", nombre: "Cocina", tarjetas: ["tiempo-cocina", "tiempos-etapa", "alertas", "mesas-vivo"] },
  { id: "clientes", nombre: "Clientes", tarjetas: ["satisfaccion", "resumen-ia", "mapa-calor"] },
];
export const vista = (id: IdVista) => VISTAS_RAPIDAS.find((v) => v.id === id)!.tarjetas;
export const COMPLETO: readonly IdTarjeta[] = IDS_TARJETAS;

/** ¿Esta lista es exactamente una vista rápida? (para marcarla en el panel) */
export function vistaDe(tarjetas: readonly IdTarjeta[]): IdVista | null {
  return VISTAS_RAPIDAS.find((v) => v.tarjetas.length === tarjetas.length && v.tarjetas.every((t, i) => t === tarjetas[i]))?.id ?? null;
}

// ── Leer y validar ─────────────────────────────────────────────────────────────────────

/** Al LEER lo guardado: ids desconocidos se ignoran, sin repetidos; vacío o nada = «Completo». */
export function normalizarTarjetas(guardadas: unknown): IdTarjeta[] {
  if (!Array.isArray(guardadas)) return [...COMPLETO];
  const vistos = new Set<IdTarjeta>();
  for (const id of guardadas) if (esIdTarjeta(id)) vistos.add(id);
  return vistos.size ? [...vistos] : [...COMPLETO];
}

/** Al GUARDAR: cada id del catálogo, sin repetidos, de 1 al total del catálogo. */
export function validarTarjetas(entrada: unknown): { ok: true; tarjetas: IdTarjeta[] } | { ok: false; error: string } {
  if (!Array.isArray(entrada) || entrada.length === 0) return { ok: false, error: "Elige al menos una tarjeta." };
  if (entrada.length > IDS_TARJETAS.length) return { ok: false, error: "Hay más tarjetas de las que existen." };
  if (!entrada.every(esIdTarjeta)) return { ok: false, error: "Hay una tarjeta que no existe." };
  if (new Set(entrada).size !== entrada.length) return { ok: false, error: "Hay tarjetas repetidas." };
  return { ok: true, tarjetas: [...entrada] };
}

// ── Qué se ve y qué se consulta ────────────────────────────────────────────────────────

/** Las tarjetas «solo Hoy» no se muestran en 7/30 días o fechas, aunque estén marcadas. */
export function tarjetasVisibles(tarjetas: readonly IdTarjeta[], tipo: TipoPeriodo): IdTarjeta[] {
  return tipo === "hoy" ? [...tarjetas] : tarjetas.filter((id) => !tarjeta(id).soloHoy);
}

/** Solo se consulta lo que piden las tarjetas visibles (si no hay resumen de IA, no se llama a Claude). */
export function consultasNecesarias(visibles: readonly IdTarjeta[]): Set<GrupoConsulta> {
  return new Set(visibles.flatMap((id) => tarjeta(id).consultas));
}

export const TODAS_LAS_CONSULTAS: ReadonlySet<GrupoConsulta> = new Set<GrupoConsulta>(["ventas", "pedidos", "cocina", "satisfaccion", "platos", "vivo"]);
