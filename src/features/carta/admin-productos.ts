import "server-only";
import { crearClienteServidor } from "@/lib/supabase/server";
import type { ProductoValidado } from "./validar-producto";
import { fechaActualLima } from "./validar-stock";

export type CategoriaAdmin = { id: string; name: string; active: boolean };
export type ProductoAdmin = {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  available: boolean;
  active: boolean;
  ingredients: string | null;
  allergens: string[];
  // US-156: bebidas con alcohol (null en los demás productos).
  alcohol_percent: number | null;
  volume_ml: number | null;
  requires_preparation?: boolean;
};

export type ResultadoCambioProducto = "OK" | "DUPLICADO" | "ERROR" | "NO_ENCONTRADO";

type FilaProducto = Omit<ProductoAdmin, "price" | "alcohol_percent"> & { price: number | string; alcohol_percent: number | string | null };

const COLUMNAS_PRODUCTO = "id, category_id, name, description, price, image_url, available, active, ingredients, allergens";
const COLUMNA_INEXISTENTE = "42703";

function registrarCodigo(error: { code?: string }): void {
  if (error.code) console.error(error.code);
}

export async function listarProductosAdmin(restauranteId: string): Promise<ProductoAdmin[]> {
  const supabase = await crearClienteServidor();
  const consultar = (columnas: string) => supabase
    .from("products")
    .select(columnas)
    .eq("restaurant_id", restauranteId)
    .order("name")
    .returns<FilaProducto[]>();

  let { data, error } = await consultar(`${COLUMNAS_PRODUCTO}, alcohol_percent, volume_ml, requires_preparation`);
  if (error?.code === COLUMNA_INEXISTENTE) ({ data, error } = await consultar(`${COLUMNAS_PRODUCTO}, alcohol_percent, volume_ml`));
  // US-156: mientras la migración de bebidas con alcohol no esté aplicada, la lista sigue
  // funcionando sin esas columnas (quedan null).
  if (error?.code === COLUMNA_INEXISTENTE) ({ data, error } = await consultar(COLUMNAS_PRODUCTO));

  if (error || !data) {
    if (error) registrarCodigo(error);
    throw new Error("No se pudieron cargar los productos.");
  }

  return data.map((producto) => ({
    ...producto,
    price: Number(producto.price),
    alcohol_percent: producto.alcohol_percent == null ? null : Number(producto.alcohol_percent),
    volume_ml: producto.volume_ml ?? null,
  }));
}

/** US-156: nombre de una categoría del restaurante (para saber si es «Bebidas con alcohol»). */
export async function nombreCategoria(restauranteId: string, categoriaId: string): Promise<string | null> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("categories")
    .select("name")
    .eq("id", categoriaId)
    .eq("restaurant_id", restauranteId)
    .maybeSingle();
  if (error) {
    registrarCodigo(error);
    throw new Error("No se pudo consultar la categoría.");
  }
  return data?.name ?? null;
}

export async function listarCategorias(restauranteId: string): Promise<CategoriaAdmin[]> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, active")
    .eq("restaurant_id", restauranteId)
    .order("sort_order")
    .order("name");

  if (error) {
    registrarCodigo(error);
    throw new Error("No se pudieron cargar las categorías.");
  }
  return data;
}

// US-148: productos sin unidades hoy (stock del día agotado), para el conteo de agotados.
// Sin fila de stock no hay límite, igual que en la carta del cliente.
export async function productosSinStockHoy(restauranteId: string): Promise<Set<string>> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("product_daily_stock")
    .select("product_id, quantity, sold")
    .eq("restaurant_id", restauranteId)
    .eq("stock_date", fechaActualLima())
    .returns<{ product_id: string; quantity: number; sold: number }[]>();

  if (error) {
    registrarCodigo(error);
    throw new Error("No se pudo consultar el stock de hoy.");
  }
  return new Set(data.filter((fila) => fila.quantity - fila.sold <= 0).map((fila) => fila.product_id));
}

function datosDeProducto(restauranteId: string, producto: ProductoValidado) {
  return {
    restaurant_id: restauranteId,
    category_id: producto.categoryId,
    name: producto.name,
    description: producto.description,
    price: producto.price,
    image_url: producto.imageUrl,
    ingredients: producto.ingredients,
    allergens: producto.allergens,
    alcohol_percent: producto.alcoholPercent,
    volume_ml: producto.volumeMl,
    ...(producto.requierePreparacion === undefined ? {} : { requires_preparation: producto.requierePreparacion }),
  };
}

export async function crearProducto(
  restauranteId: string,
  producto: ProductoValidado,
): Promise<ResultadoCambioProducto> {
  const supabase = await crearClienteServidor();
  const { requires_preparation: preparacion, ...datos } = datosDeProducto(restauranteId, producto);
  const insertar = (requiere?: boolean) => supabase.from("products").insert({
    ...datos, ...(requiere === undefined ? {} : { requires_preparation: requiere }), available: true, active: true,
  });
  let { error } = await insertar(preparacion);
  if (preparacion === true && error?.code === "PGRST204" && error.message.includes("requires_preparation")) {
    ({ error } = await insertar());
  }
  if (!error) return "OK";
  if (error.code === "23505") return "DUPLICADO";
  registrarCodigo(error);
  return "ERROR";
}

export async function editarProducto(
  restauranteId: string,
  productoId: string,
  producto: ProductoValidado,
): Promise<ResultadoCambioProducto> {
  const supabase = await crearClienteServidor();
  const { requires_preparation: preparacion, ...datos } = datosDeProducto(restauranteId, producto);
  const actualizar = (requiere?: boolean) => supabase
    .from("products")
    .update({ ...datos, ...(requiere === undefined ? {} : { requires_preparation: requiere }) })
    .eq("id", productoId)
    .eq("restaurant_id", restauranteId)
    .select("id");
  let { data, error } = await actualizar(preparacion);
  if (preparacion === true && error?.code === "PGRST204" && error.message.includes("requires_preparation")) {
    ({ data, error } = await actualizar());
  }
  if (!error) return data?.length ? "OK" : "NO_ENCONTRADO";
  if (error.code === "23505") return "DUPLICADO";
  registrarCodigo(error);
  return "ERROR";
}

async function cambiarCampoProducto(
  restauranteId: string,
  productoId: string,
  campo: "available" | "active",
  valor: boolean,
): Promise<boolean> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("products")
    .update({ [campo]: valor })
    .eq("id", productoId)
    .eq("restaurant_id", restauranteId)
    .select("id");
  if (error) {
    registrarCodigo(error);
    return false;
  }
  return data.length === 1;
}

export function cambiarDisponibilidad(
  restauranteId: string,
  productoId: string,
  disponible: boolean,
): Promise<boolean> {
  return cambiarCampoProducto(restauranteId, productoId, "available", disponible);
}

export function cambiarActivo(
  restauranteId: string,
  productoId: string,
  activo: boolean,
): Promise<boolean> {
  return cambiarCampoProducto(restauranteId, productoId, "active", activo);
}
