// US-157: la boleta de un pedido en la lista y en el detalle (solo dueño y admin la ven).
import { Insignia } from "@/components/ui";
import type { VistaBoleta } from "./pedidos-lista-logica";

export function BoletaVista({ boleta }: { boleta: VistaBoleta }) {
  if (boleta.tipo === "texto") {
    return <span className={boleta.texto === "Con error" ? "font-semibold text-peligro-texto" : "text-texto-suave"}>{boleta.texto}</span>;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <a href={boleta.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-marca-hover underline underline-offset-2">
        {boleta.texto}<span className="sr-only"> (se abre en otra pestaña)</span>
      </a>
      {boleta.prueba && <Insignia tono="info" className="px-1.5 text-[0.6875rem]">Prueba</Insignia>}
    </span>
  );
}
