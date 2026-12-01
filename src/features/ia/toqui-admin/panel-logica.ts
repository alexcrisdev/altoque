// US-170: «foto del panel» que Toqui del administrador usa para preguntas sobre su restaurante
// (carta, stock, mesas, pedidos en curso, cuentas y equipo). Lógica pura (sin base): recibe lo
// que ya leen las pantallas del panel y lo deja chico y SIN datos personales:
// - ni nombres de clientes (los pedidos y cuentas para llevar van como «Para llevar»),
// - ni nombres ni correos del personal (el equipo va solo como conteos por rol).
// Solo lectura: la foto describe; Toqui nunca cambia nada.

import type { ProductoAdmin, CategoriaAdmin } from "../../carta/admin-productos";
import type { ProductoConStock } from "../../carta/stock-diario";
import type { MesaAdmin } from "../../acceso-qr/mesas";
import type { CuentaAbierta } from "../../pago-cierre/cuentas";
import type { PedidoCocina } from "../../cocina/tipos";
import type { Miembro } from "../../equipo/logica";

/** Tope de la foto en caracteres (cabe junto a las instrucciones en MAX_CARACTERES). */
export const MAX_CARACTERES_FOTO_PANEL = 5500;
export const MAX_PEDIDOS_EN_CURSO = 12;
export const MAX_CUENTAS = 12;

const normalizar = (texto: string) =>
  texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[¿?¡!.,;:]/g, " ").replace(/\s+/g, " ").trim();

// Temas del panel. «pedidos» solo cuando habla de los que están en curso (si no, es una métrica).
const PANEL = /\b(productos?|platos?|carta|menu|categorias?|precios?|cuesta\w*|vale|alergen\w*|fotos?|stock|quedan?|disponib\w*|mesas?|qr|ocupad\w*|libres?|cuentas?|saldo\w*|deb\w*|cobr\w*|yape|plin|capturas?|verific\w*|equipo|personal|meseros?|cociner\w*|cajer\w*|administrador\w*|invitad\w*|emplead\w*|trabajador\w*)\b|\bpedidos?\s+(en\s+(cocina|curso|preparacion)|pendientes?|activos?|listos?|demorad\w*|esperando|abiertos?|ahora)\b|\b(en\s+cocina|en\s+curso|ahora\s+mismo|ahorita)\b/;
// Ventas, períodos y rankings siguen siendo de la foto de métricas.
const METRICA = /\b(vend\w*|venta\w*|gan\w*|ingreso\w*|factur\w*|ticket|promedio|pico|predic\w*|manana|semana\w*|mes|meses|ayer|dias|comparad\w*|estrellas?|satisfac\w*|cancelad\w*|tiempo\s+de\s+cocina)\b/;

/** ¿La pregunta es sobre el estado del restaurante (carta, mesas, cuentas, equipo…) y no sobre métricas? */
export function esPreguntaDelPanel(pregunta: string): boolean {
  const p = normalizar(pregunta);
  return PANEL.test(p) && !METRICA.test(p);
}

export type DatosPanel = {
  ahora: number;
  productos: ProductoAdmin[] | null;
  categorias: CategoriaAdmin[] | null;
  stockHoy: ProductoConStock[] | null;
  mesas: MesaAdmin[] | null;
  cuentas: CuentaAbierta[] | null;
  pedidos: PedidoCocina[] | null;
  esperandoPago: number | null;
  equipo: Miembro[] | null;
};

type ProductoFoto = {
  nombre: string;
  categoria: string;
  precio: number;
  agotado?: true; // marcado como no disponible o sin unidades hoy
  quedanHoy?: number; // solo si tiene stock del día registrado
  alergenos?: string[];
  sinFoto?: true;
  noPasaPorCocina?: true; // bebida envasada: pasa sola a «listo»
};

export type FotoPanel = {
  moneda: "S/";
  horaLima: string;
  carta: {
    categorias: { nombre: string; productos: number; activa: boolean }[];
    productos: ProductoFoto[];
    productosOmitidos?: number; // si la carta no cabía completa
    totalProductos: number;
    productosInactivos: number;
  } | null;
  mesas: {
    total: number;
    activas: number;
    sinQrActivo: number[];
    abiertas: { mesa: string; consumo: number; pagado: number; saldo: number; pagosPorVerificar: number }[];
  } | null;
  cuentasParaLlevarAbiertas: { saldo: number; pagosPorVerificar: number }[] | null;
  pedidosEnCurso: {
    enPreparacion: number;
    listosParaEntregar: number;
    esperandoPago: number | null;
    detalle: { numero: number; donde: string; estado: string; minutos: number; platos: number; conAlergia: boolean }[];
  } | null;
  equipo: { rol: string; activos: number; invitadosSinEntrar: number; desactivados: number }[] | null;
};

const NOMBRE_ROL: Record<string, string> = { OWNER: "Dueño", ADMIN: "Administrador", WAITER: "Mesero", KITCHEN: "Cocina", CASHIER: "Caja" };
const ESTADO_PEDIDO: Record<string, string> = { IN_PROGRESS: "en preparación", READY: "listo para entregar" };
const soles = (centimos: number) => Math.round(centimos) / 100;

export function horaLima(ahora: number): string {
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(ahora));
}

function armarCarta(d: DatosPanel): FotoPanel["carta"] {
  if (!d.productos || !d.categorias) return null;
  const nombreCategoria = new Map(d.categorias.map((c) => [c.id, c.name]));
  const stock = new Map((d.stockHoy ?? []).map((s) => [s.id, s]));
  const activos = d.productos.filter((p) => p.active);
  const productos: ProductoFoto[] = activos.map((p) => {
    const s = stock.get(p.id);
    const quedan = s && s.cantidad !== null ? Math.max(0, s.cantidad - s.vendidos) : undefined;
    return {
      nombre: p.name,
      categoria: nombreCategoria.get(p.category_id) ?? "Sin categoría",
      precio: p.price,
      ...(!p.available || quedan === 0 ? { agotado: true as const } : {}),
      ...(quedan !== undefined ? { quedanHoy: quedan } : {}),
      ...(p.allergens.length > 0 ? { alergenos: p.allergens } : {}),
      ...(!p.image_url ? { sinFoto: true as const } : {}),
      ...(p.requires_preparation === false ? { noPasaPorCocina: true as const } : {}),
    };
  });
  const porCategoria = new Map<string, number>();
  for (const p of activos) porCategoria.set(p.category_id, (porCategoria.get(p.category_id) ?? 0) + 1);
  return {
    categorias: d.categorias.map((c) => ({ nombre: c.name, productos: porCategoria.get(c.id) ?? 0, activa: c.active })),
    productos,
    totalProductos: activos.length,
    productosInactivos: d.productos.length - activos.length,
  };
}

function armarMesas(d: DatosPanel): FotoPanel["mesas"] {
  if (!d.mesas) return null;
  const activas = d.mesas.filter((m) => m.activa);
  const abiertas = (d.cuentas ?? [])
    .filter((c) => c.titulo.startsWith("Mesa "))
    .slice(0, MAX_CUENTAS)
    .map((c) => ({
      mesa: c.titulo, consumo: soles(c.consumoCentimos), pagado: soles(c.pagadoCentimos), saldo: soles(c.saldoCentimos), pagosPorVerificar: c.porVerificar,
    }));
  return {
    total: d.mesas.length,
    activas: activas.length,
    sinQrActivo: activas.filter((m) => !m.tieneQrActivo).map((m) => m.numero),
    abiertas,
  };
}

function armarParaLlevar(d: DatosPanel): FotoPanel["cuentasParaLlevarAbiertas"] {
  if (!d.cuentas) return null;
  // Sin el título: lleva el nombre del cliente.
  return d.cuentas.filter((c) => !c.titulo.startsWith("Mesa ")).slice(0, MAX_CUENTAS)
    .map((c) => ({ saldo: soles(c.saldoCentimos), pagosPorVerificar: c.porVerificar }));
}

function armarPedidos(d: DatosPanel): FotoPanel["pedidosEnCurso"] {
  if (!d.pedidos) return null;
  const enCurso = d.pedidos.filter((p) => p.estado === "IN_PROGRESS" || p.estado === "READY");
  return {
    enPreparacion: enCurso.filter((p) => p.estado === "IN_PROGRESS").length,
    listosParaEntregar: enCurso.filter((p) => p.estado === "READY").length,
    esperandoPago: d.esperandoPago,
    detalle: enCurso.slice(0, MAX_PEDIDOS_EN_CURSO).map((p) => ({
      numero: p.numero,
      donde: p.mesaNumero !== null ? `Mesa ${p.mesaNumero}` : "Para llevar",
      estado: ESTADO_PEDIDO[p.estado] ?? p.estado,
      minutos: Math.max(0, Math.round((d.ahora - new Date(p.creadoEn).getTime()) / 60_000)),
      platos: p.items.reduce((s, i) => s + i.cantidad, 0),
      conAlergia: Boolean(p.alergia),
    })),
  };
}

function armarEquipo(d: DatosPanel): FotoPanel["equipo"] {
  if (!d.equipo) return null;
  const filas = new Map<string, { activos: number; invitadosSinEntrar: number; desactivados: number }>();
  for (const m of d.equipo) {
    for (const rol of m.roles) {
      const fila = filas.get(rol) ?? { activos: 0, invitadosSinEntrar: 0, desactivados: 0 };
      if (!m.activo) fila.desactivados++;
      else if (m.pendiente) fila.invitadosSinEntrar++;
      else fila.activos++;
      filas.set(rol, fila);
    }
  }
  return [...filas].map(([rol, f]) => ({ rol: NOMBRE_ROL[rol] ?? rol, ...f }));
}

/** Arma la foto; si no cabe en el tope, quita productos del final y dice cuántos omitió. */
export function armarFotoPanel(d: DatosPanel): FotoPanel {
  const foto: FotoPanel = {
    moneda: "S/",
    horaLima: horaLima(d.ahora),
    carta: armarCarta(d),
    mesas: armarMesas(d),
    cuentasParaLlevarAbiertas: armarParaLlevar(d),
    pedidosEnCurso: armarPedidos(d),
    equipo: armarEquipo(d),
  };
  if (foto.carta) {
    const total = foto.carta.productos.length;
    while (foto.carta.productos.length > 0 && JSON.stringify(foto).length > MAX_CARACTERES_FOTO_PANEL) {
      foto.carta.productos.pop();
      foto.carta.productosOmitidos = total - foto.carta.productos.length;
    }
  }
  return foto;
}
