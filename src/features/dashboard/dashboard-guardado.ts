import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { crearClienteAdmin } from "../../lib/supabase/admin";
import { crearClienteServidor } from "../../lib/supabase/server";
import { estrellas, obtenerDashboard, type DatosDashboard } from "./dashboard";
import { combinarPartes } from "./dashboard-partes";
import type { Valor } from "./dashboard-logica";
import type { Cliente } from "./panel-vivo";
import { obtenerIdsPedidosDePrueba } from "./pedidos-de-prueba";
import { etiquetaDashboard, periodoCerrado, type ClaveDashboard } from "./periodo-logica";
import type { GrupoConsulta } from "./tarjetas";

// US-155: los números de un período CERRADO (7 días, 30 días, fechas pasadas) ya no cambian:
// se guardan con «use cache: remote» (unas horas) y la segunda vez salen al instante.
// «remote» y no «use cache»: en Vercel cada instancia tiene su propia memoria (casi nunca
// acertaría) y borrar la etiqueta solo afectaría a la instancia que atendió la cancelación; el
// almacenamiento remoto se comparte entre instancias (Vercel lo da solo, sin configurar nada).
// En local (next start) sin `cacheHandlers` queda en memoria.
//
// Dashboard personalizable: se guarda POR GRUPO de consultas (ventas, pedidos, cocina, platos), con
// la clave restaurante + rango + grupo. Así lo guardado no depende de las tarjetas que elija cada
// persona: dos tableros distintos comparten los grupos que tienen en común, y solo se consulta lo de
// las tarjetas visibles. Todos los grupos usan la MISMA etiqueta etiquetaDashboard(restauranteId):
// cancelar un pedido o marcar una devolución (estado-actions.ts, devoluciones-actions.ts) limpia todo.
//
// Hoy no pasa por aquí (sigue en vivo). Una caché no puede leer cookies: por eso usa el cliente del
// servidor. La satisfacción NO entra en la caché: order_ratings solo la leen usuarios con sesión
// (US-093), así que se calcula en vivo con la sesión (es una consulta chica).

class DashboardIncompleto extends Error {}

const servidor = () => crearClienteAdmin() as unknown as Cliente;
type GrupoGuardable = Exclude<GrupoConsulta, "satisfaccion" | "vivo">;
const GUARDABLES: readonly GrupoGuardable[] = ["ventas", "pedidos", "cocina", "platos"];

// SEGURIDAD: solo se llama con el restaurante validado por requerirPanel (dashboard-consultas.ts).
// Usa el cliente del servidor (sin RLS), así que nunca debe recibir un restaurante del navegador.
async function obtenerGrupoGuardado(
  restauranteId: string, tipo: ClaveDashboard["tipo"], desde: string, hasta: string, grupo: GrupoGuardable,
): Promise<DatosDashboard> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(etiquetaDashboard(restauranteId));
  const datos = await obtenerDashboard(restauranteId, periodoCerrado(tipo, desde, hasta), Date.now(), servidor(), new Set([grupo]));
  // Si una sección falló, no se guarda un grupo a medias (el error evita guardarlo).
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

/** Datos de un período cerrado: solo los grupos pedidos, cada uno desde su caché. Si algo falla, lanza. */
export async function obtenerDashboardGuardado(
  restauranteId: string, clave: ClaveDashboard, grupos: ReadonlySet<GrupoConsulta>,
): Promise<DatosDashboard> {
  const periodo = periodoCerrado(clave.tipo, clave.desde, clave.hasta);
  const guardables = GUARDABLES.filter((g) => grupos.has(g));
  const [base, partes, satisfaccion] = await Promise.all([
    obtenerDashboard(restauranteId, periodo, Date.now(), servidor(), new Set()), // vacío: sin consultas
    Promise.all(guardables.map(async (grupo) => ({
      grupo, datos: await obtenerGrupoGuardado(restauranteId, clave.tipo, clave.desde, clave.hasta, grupo),
    }))),
    grupos.has("satisfaccion") ? satisfaccionCerrada(restauranteId, clave) : null,
  ]);
  const datos = combinarPartes(base, partes);
  return satisfaccion ? { ...datos, satisfaccion } : datos;
}
