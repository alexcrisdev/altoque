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

-- Después de los triggers US-085 y US-094. Reutiliza el reparto de cobros
-- vigente de US-105/US-150. Solo recorre la cuenta del pago confirmado.
create function private.us165_pasar_envasados_a_listo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_pedido record; v_listo_en timestamptz;
begin
  if tg_op = 'UPDATE' and old.status = 'CONFIRMED' then return new; end if;

  for v_pedido in
    select o.id from public.orders o
    where o.restaurant_id = new.restaurant_id and o.status = 'IN_PROGRESS'
      and ((new.table_session_id is not null and o.table_session_id = new.table_session_id)
        or (new.table_session_id is null and o.id = new.order_id))
      and exists (select 1 from public.order_items i where i.order_id = o.id)
      and not exists (
        select 1 from public.order_items i where i.order_id = o.id and i.requires_preparation
      )
      and private.us105_pedido_pagado(o.id)
    order by o.id for update
  loop
    v_listo_en := clock_timestamp();
    update public.orders set status = 'READY', ready_at = v_listo_en where id = v_pedido.id;
    insert into public.order_status_history (
      order_id, restaurant_id, from_status, to_status, changed_by, reason, created_at
    ) values (
      v_pedido.id, new.restaurant_id, 'IN_PROGRESS', 'READY', null,
      'US-165: pedido pagado sin productos que requieran preparación', v_listo_en
    );
  end loop;
  return new;
end;
$$;

revoke all on function private.us165_pasar_envasados_a_listo() from public, anon, authenticated, service_role;
create trigger payments_us165_listos_envasados
  after insert or update of status on public.payments
  for each row when (new.status = 'CONFIRMED')
  execute function private.us165_pasar_envasados_a_listo();

commit;
