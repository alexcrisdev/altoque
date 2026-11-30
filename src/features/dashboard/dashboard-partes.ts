// US-155 (personalizable): junta los grupos de consultas guardados por separado en un solo
// DatosDashboard. Lógica pura (las pruebas la importan).
import type { DatosDashboard } from "./dashboard";
import type { GrupoConsulta } from "./tarjetas";

/** Qué campos de DatosDashboard llena cada grupo de consultas. */
export const CAMPOS_POR_GRUPO: Readonly<Record<GrupoConsulta, readonly (keyof DatosDashboard)[]>> = {
  ventas: ["ventas", "ticket", "serie", "metodos"],
  pedidos: ["pedidos"],
  cocina: ["cocinaMin", "tiempos"],
  satisfaccion: ["satisfaccion"],
  platos: ["top", "menos"],
  vivo: ["enVivo"],
};

/** Parte de la base vacía (sin consultas) y copia de cada parte SOLO los campos de su grupo. */
export function combinarPartes(
  base: DatosDashboard,
  partes: readonly { grupo: GrupoConsulta; datos: Partial<DatosDashboard> }[],
): DatosDashboard {
  const resultado: DatosDashboard = { ...base, fallas: [...base.fallas] };
  for (const { grupo, datos } of partes) {
    for (const campo of CAMPOS_POR_GRUPO[grupo]) {
      if (campo in datos) (resultado as Record<string, unknown>)[campo] = datos[campo];
    }
    if (datos.fallas?.length) resultado.fallas.push(...datos.fallas);
  }
  return resultado;
}
