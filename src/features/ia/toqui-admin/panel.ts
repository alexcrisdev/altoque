import "server-only";
import { listarCategorias, listarProductosAdmin } from "../../carta/admin-productos";
import { listarProductosConStock } from "../../carta/stock-diario";
import { fechaActualLima } from "../../carta/validar-stock";
import { listarMesas } from "../../acceso-qr/mesas";
import { listarCuentasAbiertas } from "../../pago-cierre/cuentas";
import { contarPedidosEsperandoPago, listarPedidosCocina } from "../../cocina/pedidos-cocina";
import { listarEquipo } from "../../equipo/equipo";
import { armarFotoPanel, type FotoPanel } from "./panel-logica";

// US-170: junta lo que el dueño ya ve en su panel con las MISMAS funciones de lectura de cada
// pantalla (carta, stock, mesas, caja, cocina y equipo). Sin SQL nuevo ni generado por la IA,
// siempre del restaurante de la sesión y con la sesión del usuario (RLS). Solo lectura.

const VIGENCIA_MS = 20_000; // el panel cambia rápido: se reusa solo unos segundos
const memoria = new Map<string, { vence: number; foto: FotoPanel }>();

// Una sección que falla no tumba la foto: queda null y Toqui dice que no tiene ese dato.
async function seguro<T>(nombre: string, tarea: () => Promise<T>): Promise<T | null> {
  try {
    return await tarea();
  } catch {
    console.error(JSON.stringify({ evento: "error", origen: `toqui-panel:${nombre}` }));
    return null;
  }
}

/** Foto del panel del restaurante: carta, stock de hoy, mesas, cuentas, pedidos en curso y equipo. */
export async function obtenerFotoPanel(restauranteId: string, ahora = Date.now()): Promise<FotoPanel> {
  const guardada = memoria.get(restauranteId);
  if (guardada && guardada.vence > ahora) return guardada.foto;

  const [productos, categorias, stockHoy, mesas, cuentas, pedidos, esperandoPago, equipo] = await Promise.all([
    seguro("productos", () => listarProductosAdmin(restauranteId)),
    seguro("categorias", () => listarCategorias(restauranteId)),
    seguro("stock", () => listarProductosConStock(restauranteId, fechaActualLima())),
    seguro("mesas", () => listarMesas(restauranteId)),
    seguro("cuentas", () => listarCuentasAbiertas(restauranteId, "/admin/cuentas")),
    seguro("pedidos", () => listarPedidosCocina(restauranteId)),
    seguro("esperando-pago", () => contarPedidosEsperandoPago(restauranteId)),
    seguro("equipo", () => listarEquipo(restauranteId)),
  ]);

  const foto = armarFotoPanel({ ahora, productos, categorias, stockHoy, mesas, cuentas, pedidos, esperandoPago, equipo });
  memoria.set(restauranteId, { vence: ahora + VIGENCIA_MS, foto });
  return foto;
}
