-- US-155 (Dashboard personalizable): qué tarjetas ve cada dueño o admin en su Dashboard y en qué
-- orden. Aditiva: una tabla nueva con su RLS; no cambia tablas ni políticas existentes.
-- Sin fila guardada = vista «Completo». El servidor valida que cada id esté en el catálogo fijo
-- (src/features/dashboard/tarjetas.ts); aquí solo se exige la forma (ids cortos, sin repetidos).

-- Forma válida de la lista: 1 a 32 ids, sin vacíos ni repetidos, solo minúsculas, números y guiones.
create or replace function private.us155_tarjetas_validas(p_tarjetas text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    cardinality(p_tarjetas) between 1 and 32
    and array_position(p_tarjetas, null) is null
    and (select count(*) = count(distinct t) and bool_and(t ~ '^[a-z0-9-]{1,40}$') from unnest(p_tarjetas) as t),
    false
  );
$$;

revoke execute on function private.us155_tarjetas_validas(text[]) from public, anon;
grant execute on function private.us155_tarjetas_validas(text[]) to authenticated;
-- El check se evalúa con los permisos de quien guarda: también el cliente de servicio (como pasó con
-- el índice de US-166) necesita poder ejecutarla.
grant execute on function private.us155_tarjetas_validas(text[]) to service_role;

create table public.dashboard_preferences (
  user_id        uuid not null references public.users(id) on delete cascade,
  restaurant_id  uuid not null references public.restaurants(id) on delete cascade,
  cards          text[] not null check (private.us155_tarjetas_validas(cards)), -- en orden
  updated_at     timestamptz not null default now(),
  primary key (user_id, restaurant_id)
);

-- updated_at siempre lo pone la base (el navegador no puede inventarlo).
create or replace function private.us155_preferencias_actualizadas()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.us155_preferencias_actualizadas() from public, anon, authenticated;

create trigger dashboard_preferences_us155_actualizadas
  before insert or update on public.dashboard_preferences
  for each row execute function private.us155_preferencias_actualizadas();

-- RLS: cada usuario solo lee y escribe SUS filas, y solo en un restaurante donde es OWNER o ADMIN activo.
alter table public.dashboard_preferences enable row level security;
revoke all on table public.dashboard_preferences from public, anon, authenticated;
grant select, insert, update, delete on table public.dashboard_preferences to authenticated;

create policy dashboard_preferences_select_propias on public.dashboard_preferences
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.has_role(restaurant_id, array['OWNER', 'ADMIN'])));

create policy dashboard_preferences_insert_propias on public.dashboard_preferences
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.has_role(restaurant_id, array['OWNER', 'ADMIN'])));

create policy dashboard_preferences_update_propias on public.dashboard_preferences
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.has_role(restaurant_id, array['OWNER', 'ADMIN'])))
  with check (user_id = (select auth.uid()) and (select private.has_role(restaurant_id, array['OWNER', 'ADMIN'])));

create policy dashboard_preferences_delete_propias on public.dashboard_preferences
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.has_role(restaurant_id, array['OWNER', 'ADMIN'])));
