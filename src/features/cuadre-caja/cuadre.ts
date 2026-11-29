import "server-only";
import { crearClienteServidor } from "../../lib/supabase/server";
import { listarCuentasAbiertas } from "../pago-cierre/cuentas";
import { etiquetaNumeroDia } from "../pedidos/numero-dia";
import { armarCuadre, diaLima, etiquetaCuenta, type CuadreDia, type PagoDelDia } from "./cuadre-logica";

// US-167: consultas FIJAS para el cuadre del día (nunca SQL generado por la IA), siempre del
// restaurante de la sesión y con el cliente de la sesión (RLS). Solo lectura.

const PAGINA = 500;
const MAXIMO = 5000; // un día normal tiene muchos menos pagos; más que esto es un error

type Db = Awaited<ReturnType<typeof crearClienteServidor>>;
type FilaPago = Omit<PagoDelDia, "cuenta"> & { table_session_id: string | null; order_id: string | null };

function fallar(origen: string): never {
  console.error(JSON.stringify({ evento: "error", origen: `cuadre:${origen}` }));
  throw new Error("No se pudo calcular el cuadre del día.");
}

/** «Mesa 3» o «Para llevar N.º 5 · 29/11» para cada sesión o pedido (sin nombres de clientes). */
async function etiquetas(db: Db, restauranteId: string, sesiones: string[], pedidos: string[]) {
  const mapa = new Map<string, string>();
  const [s, p] = await Promise.all([
    sesiones.length
      ? db.from("table_sessions").select("id, dining_tables(number)").eq("restaurant_id", restauranteId).in("id", sesiones)
        .overrideTypes<{ id: string; dining_tables: { number: number } | null }[], { merge: false }>()
      : { data: [], error: null },
    pedidos.length
      ? db.from("orders").select("id, daily_number, order_number, business_date").eq("restaurant_id", restauranteId).in("id", pedidos)
        .overrideTypes<{ id: string; daily_number: number | null; order_number: number; business_date: string | null }[], { merge: false }>()
      : { data: [], error: null },
  ]);
  if (s.error) fallar("etiquetas.sesiones");
  if (p.error) fallar("etiquetas.pedidos");
  for (const f of s.data) mapa.set(f.id, `Mesa ${f.dining_tables?.number ?? "?"}`);
  for (const f of p.data) mapa.set(f.id, `Para llevar ${etiquetaNumeroDia(Number(f.daily_number ?? f.order_number), f.business_date)}`);
  return (sesion: string | null, pedido: string | null) => mapa.get(sesion ?? pedido ?? "") ?? "Cuenta sin número";
}

/** Pagos confirmados o creados hoy (Lima), y todos los Yape aún por verificar. */
async function pagosDelDia(db: Db, restauranteId: string, desde: string, hasta: string): Promise<FilaPago[]> {
  const filas: FilaPago[] = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await db.from("payments")
      .select("method, status, amount, confirmed_at, created_at, table_session_id, order_id")
      .eq("restaurant_id", restauranteId)
      .or(`and(confirmed_at.gte."${desde}",confirmed_at.lt."${hasta}"),and(created_at.gte."${desde}",created_at.lt."${hasta}"),and(status.eq.PENDING,method.eq.YAPE)`)
      .order("id").range(inicio, inicio + PAGINA - 1)
      .overrideTypes<FilaPago[], { merge: false }>();
    if (error) fallar("pagos");
    filas.push(...data);
    if (data.length < PAGINA) return filas;
    if (filas.length >= MAXIMO) fallar("pagos.demasiados");
  }
}

export async function obtenerCuadreDia(restauranteId: string, ahora = Date.now()): Promise<CuadreDia> {
  const db = await crearClienteServidor();
  const { desdeUtc, hastaUtc } = diaLima(ahora);
  const [pagos, cuentas, cierres, devueltas] = await Promise.all([
    pagosDelDia(db, restauranteId, desdeUtc, hastaUtc),
    listarCuentasAbiertas(restauranteId),
    db.from("account_closures").select("balance, table_session_id, order_id").eq("restaurant_id", restauranteId)
      .eq("kind", "EXCEPTION").gte("closed_at", desdeUtc).lt("closed_at", hastaUtc)
      .overrideTypes<{ balance: number | string; table_session_id: string | null; order_id: string | null }[], { merge: false }>(),
    db.from("order_refunds").select("amount, order_id").eq("restaurant_id", restauranteId)
      .eq("status", "REFUNDED").gte("refunded_at", desdeUtc).lt("refunded_at", hastaUtc)
      .overrideTypes<{ amount: number | string; order_id: string }[], { merge: false }>(),
  ]);
  if (cierres.error) fallar("excepciones");
  if (devueltas.error) fallar("devoluciones");

  const sesiones = new Set<string>();
  const pedidos = new Set<string>();
  for (const f of [...pagos, ...cierres.data]) {
    if (f.table_session_id) sesiones.add(f.table_session_id);
    if (f.order_id) pedidos.add(f.order_id);
  }
  for (const d of devueltas.data) pedidos.add(d.order_id);
  const cuenta = await etiquetas(db, restauranteId, [...sesiones], [...pedidos]);

  // Monto de Yape por verificar de cada cuenta abierta (para decir cuánto revisar).
  const pendiente = new Map<string, number>();
  for (const p of pagos) {
    if (p.status !== "PENDING" || p.method !== "YAPE") continue;
    const clave = cuenta(p.table_session_id, p.order_id);
    pendiente.set(clave, (pendiente.get(clave) ?? 0) + Math.round(Number(p.amount) * 100));
  }

  return armarCuadre({
    ahora,
    pagos: pagos.map((p) => ({ ...p, cuenta: cuenta(p.table_session_id, p.order_id) })),
    cuentasAbiertas: cuentas.map((c) => ({
      titulo: c.titulo, saldoCentimos: c.saldoCentimos, porVerificar: c.porVerificar,
      pendienteCentimos: pendiente.get(etiquetaCuenta(c.titulo)) ?? 0,
    })),
    excepciones: cierres.data.map((c) => ({
      cuenta: cuenta(c.table_session_id, c.order_id), saldoCentimos: Math.round(Number(c.balance) * 100),
    })),
    devoluciones: devueltas.data.map((d) => ({ cuenta: cuenta(null, d.order_id), montoCentimos: Math.round(Number(d.amount) * 100) })),
  });
}
