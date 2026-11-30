-- US-165. Los productos existentes y sus líneas conservan la preparación
-- por defecto. Los pedidos nuevos guardan el valor de la carta en cada línea.
begin;

alter table public.products add column requires_preparation boolean not null default true;
alter table public.order_items add column requires_preparation boolean not null default true;

create function private.us165_guardar_preparacion_linea()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select p.requires_preparation into new.requires_preparation
    from public.products p
    join public.orders o on o.id = new.order_id and o.restaurant_id = p.restaurant_id
    where p.id = new.product_id;
  new.requires_preparation := coalesce(new.requires_preparation, true);
  return new;
end;
$$;

revoke all on function private.us165_guardar_preparacion_linea() from public, anon, authenticated, service_role;
create trigger order_items_us165_guardar_preparacion
  before insert on public.order_items
  for each row execute function private.us165_guardar_preparacion_linea();

-- Se difiere hasta el fin de la transacción para revisar el pedido completo.
-- QR llega a IN_PROGRESS después del pago; el asistido puede nacer ahí.
create function private.us165_pasar_envasados_a_listo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_restaurante uuid;
  v_listo_en timestamptz;
begin
  if tg_table_name = 'orders' then v_id := new.id; else v_id := new.order_id; end if;
  select restaurant_id into v_restaurante from public.orders
    where id = v_id and status = 'IN_PROGRESS' for update;
  if not found or not exists (select 1 from public.order_items where order_id = v_id)
    or exists (select 1 from public.order_items where order_id = v_id and requires_preparation) then
    return new;
  end if;
  v_listo_en := clock_timestamp();
  update public.orders set status = 'READY', ready_at = v_listo_en where id = v_id;
  insert into public.order_status_history (
    order_id, restaurant_id, from_status, to_status, changed_by, reason, created_at
  ) values (
    v_id, v_restaurante, 'IN_PROGRESS', 'READY', null,
    'US-165: pedido sin productos que requieran preparación', v_listo_en
  );
  return new;
end;
$$;

revoke all on function private.us165_pasar_envasados_a_listo() from public, anon, authenticated, service_role;
create constraint trigger orders_us165_listos_envasados
  after update of status on public.orders deferrable initially deferred
  for each row when (new.status = 'IN_PROGRESS' and old.status is distinct from new.status)
  execute function private.us165_pasar_envasados_a_listo();

create constraint trigger order_items_us165_listos_envasados
  after insert on public.order_items deferrable initially deferred
  for each row
  execute function private.us165_pasar_envasados_a_listo();

commit;
