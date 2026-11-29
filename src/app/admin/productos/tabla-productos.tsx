"use client";

// US-157: Productos y Stock del día en una sola tabla compacta. Reutiliza la lógica real:
// rellenar con la predicción (US-111/146), guardar el stock (guardarStockConPrediccionAction),
// el interruptor Disponible (cambiarDisponibilidadAction) y el formulario de producto (US-156).
// Los filtros solo OCULTAN filas: todas siguen en el formulario porque guardar exige la lista completa.
import { useActionState, useId, useOptimistic, useState, useTransition } from "react";
import { Boton, Insignia, MensajeEstado, PanelLateral } from "@/components/ui";
import { cambiarActivoAction, cambiarDisponibilidadAction } from "@/features/carta/admin-actions";
import type { CategoriaAdmin, ProductoAdmin } from "@/features/carta/admin-productos";
import { guardarStockConPrediccionAction } from "@/features/carta/stock-prediccion-actions";
import type { EstadoGuardarStock } from "@/features/carta/stock-actions";
import type { ProductoConStock } from "@/features/carta/stock-diario";
import {
  crearEstadoStock, deshacerRellenoStock, editarCantidadStock, rellenarStockConPrediccion, type SugerenciaStock,
} from "@/features/carta/rellenar-stock-logica";
import { filtrarProductos } from "@/features/carta/tabla-productos-logica";
import { categoriasParaFormulario } from "@/features/carta/categorias-admin";
import { FormularioProducto } from "./formulario-producto";

const estadoInicial: EstadoGuardarStock = { tipo: "inicial", mensaje: "" };

type Props = {
  productos: ProductoAdmin[];
  categorias: CategoriaAdmin[];
  sinStock: string[];
  stock: { fecha: string; productos: ProductoConStock[]; sugerencias: SugerenciaStock[] } | null;
};

const soles = (n: number) => `S/ ${n.toFixed(2)}`;

export function TablaProductos({ productos, categorias, sinStock, stock }: Props) {
  const id = useId();
  const [categoria, setCategoria] = useState("");
  const [busqueda, setBusqueda] = useState("");
  // Se guarda el id: al guardar, la página se refresca y el panel muestra el producto ya actualizado.
  const [editandoId, setEditando] = useState<string | null>(null);
  const editando = productos.find((p) => p.id === editandoId) ?? null;
  const [relleno, setRelleno] = useState(() => crearEstadoStock(stock?.productos ?? []));
  const [disponibles, marcarDisponible] = useOptimistic(
    new Map(productos.map((p) => [p.id, p.available])),
    (actual, cambio: { id: string; valor: boolean }) => new Map(actual).set(cambio.id, cambio.valor),
  );
  const [, iniciar] = useTransition();
  const [estado, accion, pendiente] = useActionState(async (anterior: EstadoGuardarStock, datos: FormData) => {
    const resultado = await guardarStockConPrediccionAction(anterior, datos);
    if (resultado.tipo === "exito") {
      setRelleno((actual) => ({ anteriores: null, campos: actual.campos.map((c) => ({ ...c, origen: "registrado" as const })) }));
    }
    return resultado;
  }, estadoInicial);

  const nombreCategoria = new Map(categorias.map((c) => [c.id, c.name]));
  const campos = new Map(relleno.campos.map((c) => [c.productoId, c]));
  const sugerencias = new Map((stock?.sugerencias ?? []).map((s) => [s.productoId, s]));
  const visibles = new Set(filtrarProductos(productos, { categoria, busqueda }).map((p) => p.id));
  const puedeRellenar = relleno.campos.some((c) => sugerencias.has(c.productoId));
  const sinStockHoy = new Set(sinStock);

  function cambiarDisponible(producto: ProductoAdmin) {
    const valor = !disponibles.get(producto.id);
    const datos = new FormData();
    datos.set("productoId", producto.id);
    datos.set("valor", String(valor));
    iniciar(async () => {
      marcarDisponible({ id: producto.id, valor });
      await cambiarDisponibilidadAction(datos);
    });
  }

  return (
    <>
      <form action={accion} className="grid gap-3" aria-describedby={`${id}-nota`}>
        {stock && <input type="hidden" name="fecha" value={stock.fecha} />}
        <search aria-label="Filtrar productos" className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] lg:flex lg:items-end">
          <label className="grid gap-1 text-sm font-semibold lg:w-56" data-ayuda="filtros-producto">Categoría
            <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Todas las categorías</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? "" : " (inactiva)"}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold lg:w-64">Buscar
            <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Ej. ceviche" />
          </label>
          {stock && relleno.campos.length > 0 && (
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:ml-auto">
              {puedeRellenar && (
                <Boton type="button" variante="secundario" data-tour="rellenar-stock" data-ayuda="rellenar-stock"
                  onClick={() => setRelleno((actual) => rellenarStockConPrediccion(actual, stock.sugerencias))}>
                  <span aria-hidden="true">✨</span> Rellenar stock con predicción
                </Boton>
              )}
              {relleno.anteriores !== null && (
                <Boton type="button" variante="fantasma" onClick={() => setRelleno(deshacerRellenoStock)}>Deshacer relleno</Boton>
              )}
              <Boton type="submit" cargando={pendiente} data-tour="guardar-stock">{pendiente ? "Guardando…" : "Guardar stock"}</Boton>
            </div>
          )}
        </search>

        <p className="text-xs text-texto-suave" id={`${id}-nota`}>
          <strong>Sugerencia</strong>: lo que AlToque espera vender hoy (el rango es orientativo). <strong>Stock hoy</strong> vacío = sin
          límite; 0 = agotado. Rellenar no guarda: revisa y toca «Guardar stock».
        </p>

        {estado.mensaje && (
          <p role={estado.tipo === "error" ? "alert" : "status"} className={`text-sm font-semibold ${estado.tipo === "error" ? "text-peligro-texto" : "text-exito-texto"}`}>
            {estado.mensaje}
          </p>
        )}

        {productos.length === 0 ? (
          <MensajeEstado tipo="vacio" titulo="Todavía no hay productos" descripcion="Crea el primero con «+ Nuevo producto»." />
        ) : (
          <>
            {visibles.size === 0 && <MensajeEstado tipo="vacio" titulo="No hay productos con ese filtro" descripcion="Prueba otra categoría o borra la búsqueda." />}
            <div className="tabla-compacta tabla-productos" hidden={visibles.size === 0}>
              <table>
                <caption className="sr-only">Productos con su precio, ventas de hoy, sugerencia, stock del día y disponibilidad</caption>
                <thead>
                  <tr>
                    <th scope="col">Producto</th>
                    <th scope="col" className="solo-escritorio">Categoría</th>
                    <th scope="col" className="text-right">Precio</th>
                    <th scope="col" className="text-right">Vendidos hoy</th>
                    <th scope="col" className="text-right">Sugerencia</th>
                    <th scope="col" className="text-right">Stock hoy</th>
                    <th scope="col">Disponible</th>
                  </tr>
                </thead>
                <tbody>
                  {productos.map((p) => {
                    const campo = campos.get(p.id);
                    const sugerencia = sugerencias.get(p.id);
                    const disponible = disponibles.get(p.id) ?? p.available;
                    const insuficiente = campo && campo.valor !== "" && Number(campo.valor) < campo.vendidos;
                    return (
                      <tr key={p.id} hidden={!visibles.has(p.id)} data-inactivo={!p.active || undefined}>
                        <th scope="row" data-area="nombre" className="text-left">
                          <button type="button" className="boton-producto" aria-haspopup="dialog" aria-label={`Editar ${p.name}`} onClick={() => setEditando(p.id)}>
                            {p.name}
                          </button>
                          <span className="block text-xs font-normal text-texto-suave">
                            <span className="md:hidden">{nombreCategoria.get(p.category_id)}{" · "}</span>
                            {!p.active ? "Desactivado" : !disponible ? "Agotado" : sinStockHoy.has(p.id) ? "Sin stock hoy" : "En la carta"}
                          </span>
                        </th>
                        <td className="solo-escritorio text-texto-suave">{nombreCategoria.get(p.category_id)}</td>
                        <td data-area="precio" className="text-right font-semibold tabular-nums">{soles(p.price)}</td>
                        <td data-area="vendidos" className="text-right tabular-nums"><span className="etiqueta-movil">Vend. </span>{campo?.vendidos ?? "—"}</td>
                        <td data-area="sugerencia" className="text-right tabular-nums" data-ayuda={sugerencia ? "sugerencia-stock" : undefined}>
                          <span className="etiqueta-movil">Sug. </span>
                          {sugerencia ? (
                            <span title={`Entre ${sugerencia.minimo} y ${sugerencia.maximo}`}>
                              <span className="font-semibold text-marca-hover">~{sugerencia.cantidad}</span>
                              {sugerencia.modelo.endsWith("-demo") && <Insignia tono="aviso" className="ml-1 px-1.5 text-[0.6875rem]">Demo</Insignia>}
                            </span>
                          ) : <span className="text-texto-suave">—</span>}
                        </td>
                        <td data-area="stock" className="text-right" data-tour={campo ? "stock-producto" : undefined} data-ayuda={campo ? "unidades-hoy" : undefined}>
                          {campo ? (
                            <>
                              <label htmlFor={`${id}-${p.id}`} className="mr-1.5 align-middle">
                                <span className="etiqueta-movil">Stock</span><span className="sr-only"> de hoy para {p.name}</span>
                              </label>
                              <input id={`${id}-${p.id}`} name="cantidad" type="number" inputMode="numeric" min={campo.vendidos} max={2147483647} step="1"
                                required={campo.vendidos > 0} placeholder="—" value={campo.valor}
                                aria-invalid={insuficiente || undefined} aria-describedby={insuficiente ? `${id}-${p.id}-error` : undefined}
                                onChange={(e) => { const valor = e.currentTarget.value; setRelleno((actual) => editarCantidadStock(actual, p.id, valor)); }}
                                className={`campo-compacto ${campo.origen === "prediccion" ? "campo-rellenado" : ""}`} />
                              <input type="hidden" name="productoId" value={p.id} />
                              {insuficiente && <span id={`${id}-${p.id}-error`} className="block text-xs text-peligro-texto">Mínimo {campo.vendidos} (ya vendidos)</span>}
                            </>
                          ) : <span className="text-xs text-texto-suave">—</span>}
                        </td>
                        <td data-area="disponible">
                          <button type="button" role="switch" aria-checked={disponible} aria-label={`Disponible: ${p.name}`}
                            className="interruptor" data-ayuda="disponibilidad-producto" disabled={!p.active} onClick={() => cambiarDisponible(p)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </form>

      <PanelLateral abierto={editando !== null} cerrar={() => setEditando(null)} titulo={editando ? `Editar ${editando.name}` : "Editar producto"}>
        {editando && (
          <div className="grid gap-4">
            <FormularioProducto key={editando.id} categorias={categoriasParaFormulario(categorias, editando.category_id)} producto={editando} />
            <form action={cambiarActivoAction} className="flex flex-wrap items-center gap-2 rounded-xl border border-borde p-3">
              <input type="hidden" name="productoId" value={editando.id} />
              <input type="hidden" name="valor" value={String(!editando.active)} />
              <p className="min-w-0 flex-1 text-sm text-texto-suave">
                {editando.active ? "Desactivado, el plato sale de la carta y del stock." : "Reactívalo para que vuelva a la carta."}
              </p>
              <Boton type="submit" variante="contorno">{editando.active ? "Desactivar" : "Reactivar"}</Boton>
            </form>
          </div>
        )}
      </PanelLateral>
    </>
  );
}
