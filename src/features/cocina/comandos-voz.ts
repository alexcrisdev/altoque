import { quitarDatosPersonales } from "../ia/reglas";
import type { PedidoCocina } from "./tipos";

export const MAX_FRASE_COCINA = 160;
export const AYUDA_COMANDO_COCINA = "Escribe «Mesa 4 listo» o marca el pedido en el tablero.";

type Referencia = Pick<PedidoCocina, "id" | "numero" | "mesaNumero" | "estado">;
export type ResultadoVoz = { ids: string[]; mensaje?: string };
export type CandidatoLineaVoz = { pedidoId: string; lineaId: string };

const numeros = [
  "", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez",
  "once", "doce", "trece", "catorce", "quince", "dieciseis", "diecisiete", "dieciocho", "diecinueve", "veinte",
];
const palabras = new Set([
  "mesa", "pedido", "para", "llevar", "listo", "lista", "terminado", "terminada",
  "termine", "preparado", "preparada", "ya", "marca", "marcar", "acabe", "sale", "numero",
]);

function normalizar(texto: string) {
  return texto.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\d]+/gu, " ").trim();
}

function numeroDicho(token: string) {
  if (/^\d{1,6}$/.test(token)) return Number(token);
  if (token === "un" || token === "una") return 1;
  return numeros.indexOf(token);
}

export function interpretarComando(frase: string, pedidos: readonly Referencia[]): ResultadoVoz | "ambiguo" {
  if (!frase.trim() || frase.length > MAX_FRASE_COCINA) return { ids: [], mensaje: AYUDA_COMANDO_COCINA };
  const texto = normalizar(frase);
  if (/\b(no|nunca|ni|cancel\w*|deshacer|anul\w*)\b/.test(texto)) {
    return { ids: [], mensaje: AYUDA_COMANDO_COCINA };
  }
  const directo = /^(?:(?:el|la) )?(mesa|pedido) (?:numero )?(\w+) (?:ya )?(?:esta )?list[oa]$/.exec(texto);
  if (!directo) return "ambiguo";
  const numero = numeroDicho(directo[2]);
  if (numero < 1) return "ambiguo";
  const ids = pedidos.filter((pedido) => pedido.estado === "IN_PROGRESS" &&
    (directo[1] === "mesa" ? pedido.mesaNumero : pedido.numero) === numero).map((pedido) => pedido.id);
  return { ids, mensaje: ids.length ? undefined : "Ese pedido ya no está en preparación o no figura en el tablero." };
}

export function interpretarLineaPorVoz(frase: string, pedidos: readonly PedidoCocina[]): CandidatoLineaVoz[] | null {
  if (interpretarComando(frase, pedidos) !== "ambiguo") return null;
  const partes = /^(?:la )?mesa (\w+) (.+?) (?:ya )?(?:esta )?list[oa]$/.exec(normalizar(frase));
  if (!partes) return null;
  const mesa = numeroDicho(partes[1]);
  const plato = partes[2].replace(/^(?:el|la) /, "");
  return pedidos.filter((p) => p.porLineas && p.estado === "IN_PROGRESS" && p.mesaNumero === mesa)
    .flatMap((pedido) => pedido.items.flatMap((item) => {
      const nombre = normalizar(item.nombre);
      return item.id && item.estado === "PENDING" && (nombre === plato || nombre.startsWith(plato + " "))
        ? [{ pedidoId: pedido.id, lineaId: item.id }] : [];
    }));
}

export function prepararConsultaVoz(frase: string, pedidos: readonly PedidoCocina[]) {
  const candidatos = pedidos.filter((p) => p.estado === "IN_PROGRESS");
  const tokenizados = normalizar(quitarDatosPersonales(frase)).split(" ");
  const referencias = new Set(candidatos.flatMap((p) => [p.numero, p.mesaNumero]));
  return {
    // La frase libre se reconstruye a partir de vocabulario de cocina y datos del menú.
    // Observaciones, alergias y nombres del cliente quedan fuera del mensaje.
    frase: tokenizados.filter((token, i) => palabras.has(token)
      || (["mesa", "pedido", "numero"].includes(tokenizados[i - 1]) && referencias.has(numeroDicho(token)))).join(" "),
    platosMencionados: [...new Set(candidatos.flatMap((p) => p.items.map((item) => quitarDatosPersonales(item.nombre))))]
      .filter((nombre) => {
        const plato = normalizar(nombre);
        return plato.length > 2 && (" " + tokenizados.join(" ") + " ").includes(" " + plato + " ");
      }),
    pedidos: candidatos.map((p) => ({
      numero: p.numero, mesa: p.mesaNumero, productos: p.items.map((item) => quitarDatosPersonales(item.nombre)),
    })),
  };
}

export function simularComando(consulta: ReturnType<typeof prepararConsultaVoz>): number[] {
  const tokens = consulta.frase.split(" ");
  if (!tokens.some((token) => /^(list[oa]|terminad[oa]|termine|preparad[oa]|acabe)$/.test(token))) return [];
  const referencia = /\b(mesa|pedido) (?:numero )?(\w+)/.exec(consulta.frase);
  if (referencia) {
    const numero = numeroDicho(referencia[2]);
    if (numero > 0) return consulta.pedidos
      .filter((pedido) => (referencia[1] === "mesa" ? pedido.mesa : pedido.numero) === numero)
      .map((pedido) => pedido.numero);
  }
  return consulta.pedidos.filter((p) => p.productos.some((producto) => consulta.platosMencionados.includes(producto)))
    .map((p) => p.numero);
}

export function pedidosSugeridos(respuesta: unknown, candidatos: readonly Referencia[]): string[] {
  if (typeof respuesta !== "object" || respuesta === null || !("numeros" in respuesta)) return [];
  const numeros = respuesta.numeros;
  if (!Array.isArray(numeros) || !numeros.every((numero) => Number.isSafeInteger(numero))) return [];
  return candidatos.filter((p) => p.estado === "IN_PROGRESS" && numeros.includes(p.numero)).map((p) => p.id);
}
