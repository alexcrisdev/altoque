"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui";
import { cambiarEstadoLinea } from "../pedidos/lineas-actions";
import { ETIQUETA_LINEA, type LineaPedido } from "../pedidos/lineas-pedido";
import { suscribirPedidosRestaurante } from "./pedidos-realtime";

export function ActualizarLineasMesero({ restauranteId, pedidoId }: { restauranteId: string; pedidoId: string }) {
  const router = useRouter();
  useEffect(() => suscribirPedidosRestaurante(restauranteId, () => null, (pedido) => {
    if (pedido.id === pedidoId) router.refresh();
  }, () => {}), [restauranteId, pedidoId, router]);
  return null;
}

export function EntregarLinea({ pedidoId, linea }: { pedidoId: string; linea: LineaPedido }) {
  const [guardando, iniciar] = useTransition();
  const [error, setError] = useState("");

  function entregar() {
    setError("");
    iniciar(async () => {
      const resultado = await cambiarEstadoLinea(pedidoId, linea.id, "DELIVERED");
      if (!resultado.ok) setError(resultado.mensaje);
    });
  }

  return <div className="mt-2 flex flex-wrap items-center gap-3">
    <span className="text-sm font-semibold">{ETIQUETA_LINEA[linea.estado]}</span>
    {linea.estado === "READY" && <Boton type="button" tamano="lg" cargando={guardando} onClick={entregar}>
      Entregar {linea.nombre}
    </Boton>}
    {error && <p role="alert" className="text-peligro-texto">{error}</p>}
  </div>;
}
