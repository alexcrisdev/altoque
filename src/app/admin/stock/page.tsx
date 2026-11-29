import { Suspense } from "react";
import { EncabezadoPantalla, MensajeEstado } from "@/components/ui";
import { consultarStockConPrediccionAction } from "@/features/carta/stock-prediccion-actions";
import { consultarAgotadosRecientesAction } from "@/features/dashboard/agotados-actions";
import { AgotadosRecientes } from "@/features/dashboard/agotados-recientes";
import { FormularioStock } from "./formulario-stock";
import { requerirPanel } from "@/features/auth/sesion";

export default function StockPage() {
  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <Suspense
        fallback={
          <MensajeEstado
            tipo="cargando"
            titulo="Cargando stock del día…"
          />
        }
      >
        <ContenidoStock />
      </Suspense>
    </main>
  );
}

async function ContenidoStock() {
  await requerirPanel("admin"); // US-106
  const [resultado, agotados] = await Promise.all([
    consultarStockConPrediccionAction(),
    consultarAgotadosRecientesAction(), // US-146
  ]);

  if (!resultado.ok) {
    return (
      <MensajeEstado
        tipo="error"
        titulo="No pudimos mostrar el stock"
        descripcion={resultado.mensaje}
      />
    );
  }

  const { fecha, productos, sugerencias, avisoPrediccion } = resultado;
  const fechaLegible = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    dateStyle: "long",
  }).format(new Date(`${fecha}T12:00:00-05:00`));

  return (
    <>
      <div data-tour="pantalla-stock">
        <EncabezadoPantalla
          titulo="Stock del día"
          subtitulo={`Registra cuántas unidades de platos y bebidas puedes ofrecer hoy, ${fechaLegible}.`}
        />
      </div>

      {avisoPrediccion && (
        <div className="mt-4" role="status">
          <p className="rounded-xl border border-borde bg-superficie p-4 text-sm text-texto">
            {avisoPrediccion}
          </p>
        </div>
      )}

      <FormularioStock
        key={JSON.stringify([fecha, productos])}
        fecha={fecha}
        productos={productos}
        sugerencias={sugerencias}
      />

      <AgotadosRecientes resultado={agotados} hoy={fecha} />
    </>
  );
}
