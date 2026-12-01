-- US-153 (corrección de la revisión del Sprint 12): un comentario que queda VACÍO al quitarle los
-- datos personales (por ejemplo, solo un nombre o un teléfono) no se guardaba como fragmento, y
-- comentarios_sin_indexar_ia (los 50 más nuevos sin fragmento) lo devolvía otra vez en cada consulta.
-- Con 50 o más así, los comentarios antiguos reales nunca se indexaban.
-- Arreglo (aditivo):
--   1. ai_comentarios_omitidos: solo el id de la calificación (NUNCA el texto) que ya se revisó y
--      no tiene nada útil. Nadie la lee ni escribe desde el navegador.
--   2. omitir_comentarios_ia: el servidor (service_role) marca esas calificaciones; solo las de ese
--      restaurante.
--   3. comentarios_sin_indexar_ia: misma firma; además excluye las omitidas.

-- 1. Omitidos ------------------------------------------------------------------------------
create table public.ai_comentarios_omitidos (
  rating_id     uuid primary key references public.order_ratings(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  created_at    timestamptz not null default now()
);

alter table public.ai_comentarios_omitidos enable row level security;
revoke all on table public.ai_comentarios_omitidos from public, anon, authenticated;

-- 2. Marcar ---------------------------------------------------------------------------------
create function public.omitir_comentarios_ia(p_restaurante uuid, p_ratings uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_marcados integer;
begin
  if p_restaurante is null or p_ratings is null or cardinality(p_ratings) > 50 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  insert into public.ai_comentarios_omitidos (rating_id, restaurant_id)
  select r.id, r.restaurant_id
  from public.order_ratings r
  where r.id = any (p_ratings) and r.restaurant_id = p_restaurante
  on conflict (rating_id) do nothing;
  get diagnostics v_marcados = row_count;
  return v_marcados;
end;
$$;

-- 3. Pendientes sin los omitidos ----------------------------------------------------------
create or replace function public.comentarios_sin_indexar_ia(p_restaurante uuid, p_limite integer default 50)
returns table (rating_id uuid, comentario text, service_stars smallint, waiter_stars smallint, fecha date, nombres text[])
language sql
stable
security definer
set search_path = ''
as $$
  with prueba as (
    select array_agg(prefijo || '%') as patrones from unnest(private.prefijos_pedido_prueba()) as prefijo
  ), personal as (
    select coalesce(array_agg(u.full_name), '{}') as nombres
    from public.staff_memberships sm join public.users u on u.id = sm.user_id
    where sm.restaurant_id = p_restaurante
  )
  select r.id, r.comment, r.service_stars, r.waiter_stars,
         (r.created_at at time zone 'America/Lima')::date,
         array_remove(array_append(personal.nombres, o.customer_name), null)
  from public.order_ratings r
  join public.orders o on o.id = r.order_id and o.restaurant_id = r.restaurant_id
  cross join prueba cross join personal
  where r.restaurant_id = p_restaurante
    and r.comment is not null and btrim(r.comment) <> ''
    and not coalesce(o.customer_name like any (prueba.patrones), false)
    and not exists (
      select 1 from public.order_items oi
      where oi.order_id = o.id and oi.observation like any (prueba.patrones)
    )
    and not exists (
      select 1 from public.ai_fragments f where f.source = 'REVIEW' and f.source_id = r.id::text
    )
    and not exists (
      select 1 from public.ai_comentarios_omitidos x where x.rating_id = r.id
    )
  order by r.created_at desc
  limit least(greatest(coalesce(p_limite, 50), 1), 50);
$$;

revoke all on function public.omitir_comentarios_ia(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.comentarios_sin_indexar_ia(uuid, integer) from public, anon, authenticated;
grant execute on function public.omitir_comentarios_ia(uuid, uuid[]) to service_role;
grant execute on function public.comentarios_sin_indexar_ia(uuid, integer) to service_role;
