import { Suspense } from "react";
import { EncabezadoPantalla, MensajeEstado } from "@/components/ui";
import { requerirRol } from "@/features/auth/sesion";
import { listarCategorias, listarProductosAdmin, productosSinStockHoy } from "@/features/carta/admin-productos";
import { categoriasParaFormulario } from "@/features/carta/categorias-admin";
import { consultarStockConPrediccionAction } from "@/features/carta/stock-prediccion-actions";
import { consultarAgotadosRecientesAction } from "@/features/dashboard/agotados-actions";
import { AgotadosRecientes } from "@/features/dashboard/agotados-recientes";
import { NuevoProducto } from "./nuevo-producto";
import { TablaProductos } from "./tabla-productos";

// US-157: Productos absorbe «Stock del día»: la carta, los precios y el stock de hoy en una sola tabla.
async function PanelProductos() {
  const sesion = await requerirRol(["OWNER", "ADMIN"]);
  const membresia = sesion.membresias.find((m) => m.rol === "OWNER" || m.rol === "ADMIN");
  if (!membresia) return null;
  const restauranteId = membresia.restaurantId;

  const [categorias, productos, sinStock, stock, agotados] = await Promise.all([
    listarCategorias(restauranteId),
    listarProductosAdmin(restauranteId),
    productosSinStockHoy(restauranteId),
    consultarStockConPrediccionAction(),
    consultarAgotadosRecientesAction(), // US-146
  ]);

  return (
    <>
      <div data-tour="pantalla-productos">
        <EncabezadoPantalla
          titulo="Productos"
          subtitulo="La carta, los precios y el stock de hoy en una sola tabla. Toca un producto para editarlo."
          acciones={<NuevoProducto categorias={categoriasParaFormulario(categorias)} />}
        />
      </div>
      {!stock.ok && <div className="mb-4"><MensajeEstado tipo="error" titulo="No pudimos mostrar el stock de hoy" descripcion={stock.mensaje} /></div>}
      {stock.ok && stock.avisoPrediccion && (
        <p role="status" className="mb-4 rounded-xl border border-borde bg-superficie p-3 text-sm">{stock.avisoPrediccion}</p>
      )}
      <TablaProductos
        // Empieza de nuevo solo si cambia el día o la lista de productos (uno nuevo o desactivado).
        // Al guardar el stock no se reinicia: así se ve el mensaje «Stock del día guardado».
        key={stock.ok ? `${stock.fecha}:${stock.productos.map((p) => p.id).join(",")}` : "sin-stock"}
        productos={productos}
        categorias={categorias}
        sinStock={[...sinStock]}
        stock={stock.ok ? { fecha: stock.fecha, productos: stock.productos, sugerencias: stock.sugerencias } : null}
      />
      {stock.ok && <AgotadosRecientes resultado={agotados} hoy={stock.fecha} />}
    </>
  );
}

export default function ProductosPage() {
  return (
    <main id="contenido-principal" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <Suspense fallback={<MensajeEstado tipo="cargando" titulo="Cargando productos…" />}>
        <PanelProductos />
      </Suspense>
    </main>
  );
}
