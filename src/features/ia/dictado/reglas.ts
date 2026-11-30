import { quitarDatosPersonales } from "../reglas";

export type ProductoDictado = { id: string; name: string; available: boolean };
export type LineaDictada = { productoId: string; cantidad: number; observacion: string | null };

// Solo se transmiten palabras de esta lista fija y nombres de productos de la carta.
// Todo lo demás permanece en el servidor y se señala para revisión manual.
const PALABRAS = new Set("un una uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte y con sin para mesa de la el los las por favor poco mucho extra picante sal azucar hielo limon salsa separado aparte bien cocido termino medio".split(" "));
const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const NUMEROS: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20 };
const CANTIDAD = `\\d+|${Object.keys(NUMEROS).join("|")}`;

function patronNombre(nombre: string) {
  return normalizar(nombre).split(/(\s+)/).map((parte) => {
    if (/^\s+$/.test(parte)) return "\\s+";
    const literal = parte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return /^[a-z]{3,}$/.test(parte) && !parte.endsWith("s") ? `${literal}s?` : literal;
  }).join("");
}

export function prepararDictado(texto: string, productos: ProductoDictado[]) {
  const vocabulario = new Set(PALABRAS);
  for (const producto of productos) {
    for (const palabra of normalizar(producto.name).match(/[a-z]+|\d+/g) ?? []) {
      vocabulario.add(palabra);
      if (palabra.length > 3) vocabulario.add(`${palabra}s`);
    }
  }
  let ocultado = false;
  const fragmentos: string[] = [];
  let pendiente = "";
  function guardarFragmento() {
    if (pendiente) fragmentos.push(pendiente);
    pendiente = "";
  }
  const protegido = quitarDatosPersonales(texto);
  const limpio = protegido.replace(/\[[^\]]+\]|[\p{L}]+|\d+|[^\s\p{L}\d]+/gu, (palabra, posicion: number) => {
    if (/^\d{1,2}$/.test(palabra) || vocabulario.has(normalizar(palabra)) || /^[,.;]$/.test(palabra)) { guardarFragmento(); return palabra; }
    ocultado = true;
    const anterior = protegido.slice(0, posicion);
    if (pendiente && !anterior.endsWith(pendiente + " ")) guardarFragmento();
    pendiente = pendiente ? `${pendiente} ${palabra}` : palabra;
    return "[omitido]";
  });
  guardarFragmento();
  // La entrada libre no sale del servidor: se envían índices de un vocabulario
  // construido solo con palabras fijas y palabras del catálogo.
  const leyenda = [...vocabulario].sort();
  const indices = new Map(leyenda.map((palabra, indice) => [palabra, indice]));
  const codificado = limpio.replace(/\[omitido\]|[\p{L}]+|\d+|[^\s\p{L}\d]+/gu, (palabra) => {
    const indice = indices.get(normalizar(palabra));
    if (indice !== undefined) return `p${indice}`;
    if (/^\d{1,2}$/.test(palabra)) return `n${palabra}`;
    if (/^[,.;]$/.test(palabra)) return "pausa";
    return "omitido";
  });
  return { texto: limpio, codificado, leyenda, ocultado, fragmentos };
}

export const ESQUEMA_DICTADO = {
  type: "object", additionalProperties: false, required: ["items", "noReconocido"], properties: {
    items: { type: "array", items: { type: "object", additionalProperties: false,
      required: ["productoId", "cantidad", "observacion"], properties: {
        productoId: { type: "string" }, cantidad: { type: "integer" },
        observacion: { anyOf: [{ type: "string" }, { type: "null" }] },
      } } },
    noReconocido: { type: "array", items: { type: "string" } },
  },
};

export function validarDictado(valor: unknown, productos: ProductoDictado[]) {
  if (!valor || typeof valor !== "object" || !("items" in valor) || !Array.isArray(valor.items) || !("noReconocido" in valor) || !Array.isArray(valor.noReconocido)) return null;
  const disponibles = new Set(productos.filter((p) => p.available).map((p) => p.id));
  const vistos = new Set<string>();
  let descartados = false;
  const items: LineaDictada[] = [];
  for (const item of valor.items.slice(0, 30)) {
    if (!item || typeof item !== "object" || typeof item.productoId !== "string" || !disponibles.has(item.productoId) || vistos.has(item.productoId) || !Number.isInteger(item.cantidad) || item.cantidad < 1 || item.cantidad > 20 || !(item.observacion === null || typeof item.observacion === "string") || (typeof item.observacion === "string" && item.observacion.length > 140)) { descartados = true; continue; }
    vistos.add(item.productoId);
    items.push({ productoId: item.productoId, cantidad: item.cantidad, observacion: item.observacion });
  }
  return { items, pendiente: descartados || valor.items.length > 30 || valor.noReconocido.length > 0 };
}

export function simularDictado(texto: string, productos: ProductoDictado[]) {
  const frase = normalizar(texto);
  const items = productos.flatMap((producto) => {
    const coincidencia = frase.match(new RegExp(`(?:^|\\s)(${CANTIDAD})\\s+${patronNombre(producto.name)}(?=\\s|$|[,.;])`));
    if (!coincidencia) return [];
    return [{ productoId: producto.id, cantidad: NUMEROS[coincidencia[1]] ?? Number(coincidencia[1]), observacion: null }];
  });
  return { items, noReconocido: items.length ? [] : ["Revisa el pedido manualmente"] };
}

// Solo corrige un pedido completo y sin ambigüedad; los casos complejos los revisa la persona.
export function coincidenciaExacta(texto: string, productos: ProductoDictado[]): LineaDictada | null {
  const frase = normalizar(texto).trim();
  const coincidencias = productos.filter((p) => p.available).flatMap((producto) => {
    const coincidencia = frase.match(new RegExp(`^(${CANTIDAD})\\s+${patronNombre(producto.name)}[.,;]?$`));
    if (!coincidencia) return [];
    const cantidad = NUMEROS[coincidencia[1]] ?? Number(coincidencia[1]);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 20) return [];
    return [{ productoId: producto.id, cantidad, observacion: null }];
  });
  return coincidencias.length === 1 ? coincidencias[0] : null;
}
