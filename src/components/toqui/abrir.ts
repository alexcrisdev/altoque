// US-155: abrir el chat de Toqui desde otra parte de la pantalla (por ejemplo el botón
// «Pregúntale a Toqui» del Dashboard). Toqui escucha este evento del navegador.
export const EVENTO_ABRIR_TOQUI = "altoque:abrir-toqui";

export function abrirToqui(): void {
  window.dispatchEvent(new Event(EVENTO_ABRIR_TOQUI));
}
