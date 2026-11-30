import { textoAlergia } from "../pedidos/alergias";
import type { PedidoCocina } from "./tipos";

const lista = new Intl.ListFormat("es-PE", { style: "long", type: "conjunction" });
export const PREFERENCIA_LECTURA_KDS = "altoque:cocina:lectura-pedidos";

export function destinoCocina(pedido: Pick<PedidoCocina, "modalidad" | "mesaNumero">): string {
  if (pedido.modalidad === "TAKEAWAY") return "Para llevar";
  return pedido.mesaNumero === null ? "En mesa" : `Mesa ${pedido.mesaNumero}`;
}

export function textoParaLeerPedido(pedido: PedidoCocina): string {
  const platos = lista.format(pedido.items.map((item) => item.cantidad === 1
    ? "un " + item.nombre
    : item.cantidad + " de " + item.nombre));
  const alergia = textoAlergia(pedido.alergia);
  const destino = destinoCocina(pedido);
  return `Nuevo: ${destino}${platos ? `, ${platos}` : ""}.${alergia ? ` Atención, alergia a ${alergia.slice("Alergia: ".length)}.` : ""}`;
}

export function sugerenciasAgruparPedidos(pedidos: readonly PedidoCocina[]) {
  const grupos = new Map<string, { clave: string; nombre: string; cantidad: number }>();
  for (const pedido of pedidos) {
    if (pedido.estado !== "IN_PROGRESS" || pedido.alergia?.respuesta === "YES") continue;
    for (const item of pedido.items) {
      // Una observación puede cambiar la preparación. La tarjeta sigue mostrando
      // estos platos, pero la sugerencia no los mezcla con las porciones normales.
      if (item.observacion?.trim() || (item.estado && item.estado !== "PENDING")) continue;
      const clave = item.productoId ?? item.nombre;
      const anterior = grupos.get(clave);
      if (anterior) anterior.cantidad += item.cantidad;
      else grupos.set(clave, { clave, nombre: item.nombre, cantidad: item.cantidad });
    }
  }
  return [...grupos.values()].filter((grupo) => grupo.cantidad > 1)
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, "es-PE"));
}

export function vozDisponible(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

export function textosDeLlegada(pedidos: readonly PedidoCocina[]): string[] {
  const textos = pedidos.slice(0, 3).map(textoParaLeerPedido);
  const faltantes = pedidos.length - textos.length;
  if (faltantes > 0) {
    textos[2] += faltantes === 1 ? " Y un pedido más." : " Y " + faltantes + " pedidos más.";
  }
  return textos;
}

function leerTexto(texto: string, terminado: () => void, error: () => void) {
  const anuncio = new window.SpeechSynthesisUtterance(texto);
  anuncio.lang = "es-PE";
  anuncio.onend = terminado;
  anuncio.onerror = error;
  const voz = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase() === "es-pe");
  if (voz) anuncio.voice = voz;
  window.speechSynthesis.speak(anuncio);
}

export function crearColaLectura(leer = leerTexto) {
  const pendientes: string[] = [];
  let ocupado = false;
  let pausa: ReturnType<typeof setTimeout> | undefined;
  let version = 0;

  function siguiente(tono: () => void) {
    const texto = pendientes.shift();
    ocupado = texto !== undefined;
    if (texto === undefined) return;
    const actual = version;
    let resuelto = false;
    const terminar = (fallo = false) => {
      if (resuelto || actual !== version) return;
      resuelto = true;
      if (fallo) tono();
      pausa = setTimeout(() => siguiente(tono), 300);
    };
    try {
      leer(texto, () => terminar(), () => terminar(true));
    } catch {
      terminar(true);
    }
  }

  return {
    agregar(textos: readonly string[], tono: () => void) {
      pendientes.push(...textos);
      if (!ocupado) siguiente(tono);
    },
    cancelar() {
      version++;
      clearTimeout(pausa);
      pendientes.length = 0;
      ocupado = false;
    },
  };
}
