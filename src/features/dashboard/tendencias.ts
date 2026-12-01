import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { crearClienteServidor } from "../../lib/supabase/server";
import { esPedidoDePrueba, obtenerIdsPedidosDePrueba } from "./pedidos-de-prueba";
import { rangoLimaAUtc } from "./ventas-logica";
import {
  calcularProductosMasVendidos,
  contarPedidosPorEstado,
  type ConteoPedidos,
  type PedidoTendencia,
  type ProductoMasVendido,
} from "./tendencias-logica";

export type ResumenTendencias = ConteoPedidos & {
  productos: ProductoMasVendido[];
};

const TAMANO_PAGINA = 500;
const MAXIMO_INTENTOS = 2;

export async function obtenerTendencias(
  restauranteId: string,
  desde: string,
  hasta: string,
  idsDePrueba?: ReadonlySet<string>,
  // US-152: Toqui pide la lista completa para saber los menos vendidos. Por defecto, top 5.
  limiteProductos = 5,
  // US-155: opcional (el Dashboard de períodos cerrados lo pasa desde su caché). Sin él, la sesión.
  cliente?: SupabaseClient,
): Promise<ResumenTendencias> {
  // Un rango inválido no llega a consultar la base.
  const { desdeUtc, hastaUtcExclusivo } = rangoLimaAUtc(
    desde,
    hasta,
  );

  if (!restauranteId.trim()) {
    throw new Error("No se pudo identificar el restaurante.");
  }

  try {
    const supabase = cliente ?? await crearClienteServidor();

    for (let intento = 0; intento < MAXIMO_INTENTOS; intento++) {
      // Cada intento empieza sin datos de la lectura anterior.
      const pedidos: PedidoTendencia[] = [];
      let inicio = 0;
      let totalEsperado: number | null = null;

      while (true) {
        const { data, error, count } = await supabase
          .from("orders")
          .select(
            "id, status, created_at, order_items(product_id, product_name, quantity)",
            { count: "exact" },
          )
          .eq("restaurant_id", restauranteId)
          .gte("created_at", desdeUtc)
          .lt("created_at", hastaUtcExclusivo)
          .order("id", { ascending: true })
          .range(inicio, inicio + TAMANO_PAGINA - 1)
          .overrideTypes<PedidoTendencia[], { merge: false }>();

        if (error) {
          console.error("obtenerTendencias", error.code);
          throw new Error("Consulta fallida.");
        }

        if (
          data === null ||
          count === null ||
          !Number.isSafeInteger(count) ||
          count < 0
        ) {
          throw new Error("Consulta incompleta.");
        }

        // DEF-007: si cambia el conteo, descartamos este intento
        // y repetimos la lectura completa una sola vez.
        if (totalEsperado !== null && count !== totalEsperado) {
          break;
        }

        totalEsperado = count;
        pedidos.push(...data);
        inicio += data.length;

        if (inicio > totalEsperado) {
          throw new Error("La consulta devolvió datos inconsistentes.");
        }

        if (inicio === totalEsperado) {
          // Los cancelados cuentan por estado, pero no suman al top.
          const marcas = idsDePrueba ?? await obtenerIdsPedidosDePrueba(supabase, restauranteId);
          const reales = pedidos.filter((pedido) => !esPedidoDePrueba(pedido.id, marcas));
          const productos = calcularProductosMasVendidos(reales, limiteProductos);
          const { porEstado, total } = contarPedidosPorEstado(reales);

          return { productos, porEstado, total };
        }

        if (data.length === 0) {
          throw new Error("Faltan pedidos por consultar.");
        }
      }
    }

    throw new Error("Los pedidos siguen cambiando durante la consulta.");
  } catch {
    // No exponemos errores internos ni devolvemos resultados parciales.
    throw new Error(
      "No se pudieron consultar las tendencias. Intenta de nuevo.",
    );
  }
}
