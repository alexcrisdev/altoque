-- US-153 (corrección de la revisión del Sprint 12): la búsqueda de opiniones podía volver VACÍA con
-- muchos restaurantes. El índice HNSW devuelve solo `hnsw.ef_search` (40) vecinos de TODA la tabla y
-- recién después se filtraba por restaurante: si los más parecidos eran de otros restaurantes, no
-- quedaba ninguno del propio.
-- Arreglo (pgvector >= 0.8.0; en local hay 0.8.2): «iterative scan». Si tras filtrar faltan filas,
-- el índice sigue buscando más vecinos (hasta hnsw.max_scan_tuples). Se activa SOLO dentro de esta
-- función (cláusula SET) y el resultado se vuelve a ordenar por distancia (relaxed_order puede
-- devolverlos levemente desordenados).
-- Misma firma, mismos permisos (solo service_role). Aditiva: solo reemplaza la función.

-- Carga la librería de pgvector en esta conexión: así `hnsw.iterative_scan` ya existe como parámetro
-- y la base deja guardarlo en la función (si no, «permission denied to set parameter»).
select '[0]'::extensions.vector;

create or replace function public.buscar_fragmentos_ia(
  p_restaurante uuid,
  p_fuente text,
  p_embedding extensions.vector(384),
  p_cantidad integer default 10,
  p_similitud_minima double precision default 0
)
returns table (
  id uuid, source_id text, content text, service_stars smallint, waiter_stars smallint,
  source_date date, similitud double precision
)
language sql
stable
security definer
set search_path = ''
set hnsw.iterative_scan = 'relaxed_order'
as $$
  with cercanos as materialized (
    select f.id, f.source_id, f.content, f.service_stars, f.waiter_stars, f.source_date,
           f.embedding operator(extensions.<=>) p_embedding as distancia
    from public.ai_fragments f
    where f.source = p_fuente
      and (
        (p_fuente = 'REVIEW' and p_restaurante is not null and f.restaurant_id = p_restaurante)
        or (p_fuente = 'MANUAL' and f.restaurant_id is null)
      )
      and 1 - (f.embedding operator(extensions.<=>) p_embedding) >= coalesce(p_similitud_minima, 0)
    order by f.embedding operator(extensions.<=>) p_embedding
    limit least(greatest(coalesce(p_cantidad, 10), 1), 20)
  )
  select c.id, c.source_id, c.content, c.service_stars, c.waiter_stars, c.source_date, 1 - c.distancia as similitud
  from cercanos c
  order by c.distancia;
$$;

revoke all on function public.buscar_fragmentos_ia(uuid, text, extensions.vector, integer, double precision) from public, anon, authenticated;
grant execute on function public.buscar_fragmentos_ia(uuid, text, extensions.vector, integer, double precision) to service_role;
