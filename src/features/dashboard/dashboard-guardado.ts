import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { crearClienteAdmin } from "../../lib/supabase/admin";
import { crearClienteServidor } from "../../lib/supabase/server";
import { estrellas, obtenerDashboard, type DatosDashboard } from "./dashboard";
import type { Valor } from "./dashboard-logica";
import type { Cliente } from "./panel-vivo";
import { obtenerIdsPedidosDePrueba } from "./pedidos-de-prueba";
import { etiquetaDashboard, periodoCerrado, type ClaveDashboard } from "./periodo-logica";

// US-155: los números de un período CERRADO (7 días, 30 días, fechas pasadas) ya no cambian:
// se guardan por restaurante y rango («use cache: remote», unas horas) y la segunda vez salen al
// instante. «remote» y no «use cache»: en Vercel cada instancia tiene su propia memoria (casi nunca
// acertaría) y borrar la etiqueta solo afectaría a la instancia que atendió la cancelación; el
// almacenamiento remoto se comparte entre instancias (Vercel lo da solo, sin configurar nada).
// En local (next start) sin `cacheHandlers` queda en memoria, igual que antes.
// Hoy no pasa por aquí (sigue en vivo). Al cancelar un pedido o marcar una devolución se borra la
// etiqueta del restaurante (estado-actions.ts y devoluciones-actions.ts).
//
// Una caché no puede leer cookies: por eso usa el cliente del servidor. El restaurante SIEMPRE
// viene de requerirPanel (dashboard-consultas.ts) y cada consulta filtra por él.
// La satisfacción NO entra en la caché: order_ratings solo la leen usuarios con sesión (US-093), así
// que se calcula en vivo con la sesión (es una consulta chica).

class DashboardIncompleto extends Error {}

const servidor = () => crearClienteAdmin() as unknown as Cliente;

// SEGURIDAD: solo se llama con el restaurante validado por requerirPanel (dashboard-consultas.ts).
// Usa el cliente del servidor (sin RLS), así que nunca debe recibir un restaurante del navegador.
export async function obtenerDashboardGuardado(
  restauranteId: string, tipo: ClaveDashboard["tipo"], desde: string, hasta: string,
): Promise<DatosDashboard> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(etiquetaDashboard(restauranteId));
  const datos = await obtenerDashboard(restauranteId, periodoCerrado(tipo, desde, hasta), Date.now(), servidor(), false);
  // Si una sección falló, no se guarda un Dashboard a medias (el error evita guardarlo).
  if (datos.fallas.length > 0) throw new DashboardIncompleto("Dashboard incompleto");
  return datos;
}

// Pedidos de prueba del restaurante (US-111), guardados igual que los datos: en un período cerrado
// no aparecen pedidos de prueba nuevos. Se devuelven como lista (lo guardado debe poder copiarse).
async function idsPruebaGuardados(restauranteId: string): Promise<string[]> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(etiquetaDashboard(restauranteId));
  return [...await obtenerIdsPedidosDePrueba(servidor(), restauranteId)];
}

/** Satisfacción de un período cerrado y de su anterior, en vivo con la sesión (RLS). */
export async function satisfaccionCerrada(restauranteId: string, clave: ClaveDashboard): Promise<Valor> {
  const periodo = periodoCerrado(clave.tipo, clave.desde, clave.hasta);
  const [ids, supabase] = await Promise.all([idsPruebaGuardados(restauranteId), crearClienteServidor()]);
  const prueba = new Set(ids);
  const [actual, anterior] = await Promise.all([
    estrellas(supabase, restauranteId, periodo, prueba).catch(() => null),
    estrellas(supabase, restauranteId, periodo.anterior, prueba).catch(() => null),
  ]);
  return { actual, anterior };
}
