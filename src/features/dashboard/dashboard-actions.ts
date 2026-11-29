"use server";

import { refresh, updateTag } from "next/cache";
import { requerirPanel } from "../auth/sesion";
import { etiquetaResumen, olvidarFalla } from "../ia/resumen-dashboard/resumen";
import { leerPeriodo } from "./periodo-logica";

// US-155: «Actualizar resumen». Borra el resumen guardado de ESTE restaurante y período y
// recarga: el siguiente pedido llama otra vez a Claude (respeta el límite de uso de IA).
export async function actualizarResumenAction(formData: FormData): Promise<void> {
  const { restauranteId } = await requerirPanel("admin");
  const texto = (nombre: string) => {
    const valor = formData.get(nombre);
    return typeof valor === "string" && valor ? valor : undefined;
  };
  const lectura = leerPeriodo({ periodo: texto("periodo"), desde: texto("desde"), hasta: texto("hasta") });
  if (!lectura.ok) return;
  const etiqueta = etiquetaResumen(restauranteId, lectura.periodo);
  olvidarFalla(etiqueta);
  updateTag(etiqueta);
  refresh();
}
