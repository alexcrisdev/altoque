-- US-164: estados por línea. Requiere 20261130150000_us165_preparacion_cocina.sql.
-- Este archivo se entrega para revisión. No se ha ejecutado.
begin;

alter table public.order_items
  add column status text not null default 'PENDING',
  add column ready_at timestamptz,
  add column delivered_at timestamptz;

alter table public.orders add column lines_updated_at timestamptz;

-- US-062 protege el consumo de cuentas cerradas. Durante el backfill
-- solo se anotan estados y fechas históricos, sin tocar cantidades ni pagos.
alter table public.order_items disable trigger order_items_impedir_cuenta_cerrada;

-- Las cuentas que ya estaban listas o entregadas conservan su estado. Se
-- recuperan las fechas del historial cuando el pedido ya limpió ready_at.
with marcas as (
  select o.id, o.status, o.created_at,
    coalesce(o.ready_at, h.lista, h.entregada, o.created_at) as lista,
    coalesce(h.entregada, o.created_at) as entregada
  from public.orders o
  left join lateral (
    select
      max(s.created_at) filter (where s.to_status = 'READY') as lista,
      max(s.created_at) filter (where s.to_status = 'DELIVERED') as entregada
    from public.order_status_history s
    where s.order_id = o.id and s.restaurant_id = o.restaurant_id
  ) h on true
  where o.status in ('READY', 'DELIVERED')
)
update public.order_items i
set status = m.status, ready_at = m.lista,
    delivered_at = case when m.status = 'DELIVERED' then m.entregada end
from marcas m
where i.order_id = m.id;

update public.order_items i
set status = 'READY', ready_at = o.created_at
from public.orders o
where i.order_id = o.id and not i.requires_preparation
  and o.status in ('PENDING', 'ACCEPTED', 'IN_PROGRESS');

alter table public.order_items enable trigger order_items_impedir_cuenta_cerrada;

alter table public.order_items
  add constraint order_items_us164_estado_y_fechas check (
    (status = 'PENDING' and ready_at is null and delivered_at is null)
    or (status = 'READY' and ready_at is not null and delivered_at is null)
    or (status = 'DELIVERED' and ready_at is not null and delivered_at is not null)
  );

create function private.us164_estado_inicial_linea()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.requires_preparation then
    new.status := 'PENDING';
    new.ready_at := null;
  else
    new.status := 'READY';
    new.ready_at := clock_timestamp();
  end if;
  new.delivered_at := null;
  return new;
end;
$$;

-- Orden alfabético: US-165 copia requires_preparation de la carta primero.
create trigger order_items_zz_us164_estado_inicial
  before insert on public.order_items
  for each row execute function private.us164_estado_inicial_linea();

-- Si ya se preparó un plato o se entregó una línea, las RPC antiguas de
-- modificación no deben borrar o alterar lo que cocina o salón ya procesaron.
create function private.us164_proteger_lineas_procesadas()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.quantity, new.observation, new.subtotal, new.product_id)
      is not distinct from (old.quantity, old.observation, old.subtotal, old.product_id) then
      return new;
    end if;
  end if;
  if exists (
    select 1 from public.orders o where o.id = old.order_id and o.status = 'IN_PROGRESS'
  ) and exists (
    select 1 from public.order_items i
    where i.order_id = old.order_id and (i.status = 'DELIVERED' or (i.requires_preparation and i.status = 'READY'))
  ) then
    raise exception 'ORDER_PARTIALLY_PROCESSED' using errcode = '22023';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger order_items_us164_proteger_procesadas
  before update of quantity, observation, subtotal, product_id or delete on public.order_items
  for each row execute function private.us164_proteger_lineas_procesadas();

-- Las acciones de pedido entero mantienen el mismo flujo en ambos paneles.
-- También sincroniza las líneas de los pedidos para llevar sin habilitarles
-- las acciones individuales.
create function private.us164_reflejar_estado_pedido()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ahora timestamptz := clock_timestamp();
begin
  -- En mostrador, cobrar y cerrar puede ocurrir antes de entregar. Se conserva
  -- el cambio del pedido entero sin escribir líneas de una cuenta cerrada.
  if new.modality = 'TAKEAWAY' and exists (
    select 1 from public.account_closures where order_id = new.id
  ) then return new; end if;

  if new.status = 'READY' then
    update public.order_items set status = 'READY', ready_at = coalesce(new.ready_at, v_ahora)
      where order_id = new.id and status = 'PENDING';
  elsif new.status = 'DELIVERED' then
    update public.order_items
      set status = 'DELIVERED', ready_at = coalesce(ready_at, old.ready_at, v_ahora), delivered_at = v_ahora
      where order_id = new.id and status <> 'DELIVERED';
  elsif old.status = 'READY' and new.status = 'IN_PROGRESS' and not exists (
    select 1 from public.order_items where order_id = new.id and status = 'PENDING'
  ) then
    -- Si la RPC individual ya dejó una línea PENDING, no retroceder las otras.
    update public.order_items set status = 'PENDING', ready_at = null
      where order_id = new.id and requires_preparation and status = 'READY'
        and ready_at >= v_ahora - interval '5 minutes';
    if not found then raise exception 'INVALID_TRANSITION' using errcode = '22023'; end if;
  end if;
  return new;
end;
$$;

create trigger orders_us164_reflejar_estado
  after update of status on public.orders
  for each row when (old.status is distinct from new.status)
  execute function private.us164_reflejar_estado_pedido();

create function public.cambiar_estado_linea_cocina(p_linea_id uuid, p_estado text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_usuario uuid := auth.uid();
  v_pedido public.orders%rowtype;
  v_linea public.order_items%rowtype;
  v_roles text[];
  v_siguiente text;
  v_ahora timestamptz;
begin
  if v_usuario is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_estado is null or p_estado not in ('READY', 'DELIVERED', 'PENDING') then
    raise exception 'INVALID_TRANSITION' using errcode = '22023';
  end if;

  -- Todas las líneas de un pedido se actualizan bajo el mismo bloqueo.
  select o.* into v_pedido from public.orders o
    join public.order_items i on i.order_id = o.id
    where i.id = p_linea_id for update of o;
  if not found then raise exception 'ORDER_ITEM_NOT_FOUND' using errcode = 'P0002'; end if;

  v_roles := case when p_estado = 'DELIVERED' then array['WAITER'] else array['KITCHEN'] end;
  if not private.has_role(v_pedido.restaurant_id, v_roles) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_pedido.modality <> 'DINE_IN' or v_pedido.status not in ('IN_PROGRESS', 'READY') then
    raise exception 'INVALID_TRANSITION' using errcode = '22023';
  end if;

  select * into v_linea from public.order_items
    where id = p_linea_id and order_id = v_pedido.id for update;
  if not found then raise exception 'ORDER_ITEM_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_linea.status = p_estado then return v_pedido.status; end if;
  if (v_linea.status, p_estado) not in (
    ('PENDING', 'READY'), ('READY', 'PENDING'), ('READY', 'DELIVERED')
  ) or (p_estado <> 'DELIVERED' and not v_linea.requires_preparation) then
    raise exception 'INVALID_TRANSITION' using errcode = '22023';
  end if;
  if p_estado = 'DELIVERED' and v_pedido.source = 'QR' and not exists (
    select 1 from public.order_items i where i.order_id = v_pedido.id and i.requires_preparation
  ) and not private.us105_pedido_pagado(v_pedido.id) then
    raise exception 'ORDER_AWAITS_PAYMENT' using errcode = '22023';
  end if;

  v_ahora := clock_timestamp();
  if p_estado = 'PENDING' and v_ahora > v_linea.ready_at + interval '5 minutes' then
    raise exception 'UNDO_EXPIRED' using errcode = '22023';
  end if;

  update public.order_items
    set status = p_estado,
        ready_at = case when p_estado = 'READY' then v_ahora when p_estado = 'DELIVERED' then ready_at end,
        delivered_at = case when p_estado = 'DELIVERED' then v_ahora end
    where id = v_linea.id;

  select case
    when bool_and(i.status = 'DELIVERED') then 'DELIVERED'
    when bool_and(i.status in ('READY', 'DELIVERED')) then 'READY'
    else 'IN_PROGRESS' end into v_siguiente
  from public.order_items i where i.order_id = v_pedido.id;

  if v_siguiente <> v_pedido.status then
    update public.orders
      set status = v_siguiente, ready_at = case when v_siguiente = 'READY' then v_ahora end,
        lines_updated_at = v_ahora
      where id = v_pedido.id;
    insert into public.order_status_history (
      order_id, restaurant_id, from_status, to_status, changed_by, reason, created_at
    ) values (
      v_pedido.id, v_pedido.restaurant_id, v_pedido.status, v_siguiente, v_usuario, 'US-164: estado por líneas', v_ahora
    );
  else
    -- Realtime publica orders. Avisar incluso si el estado del pedido sigue igual.
    update public.orders set lines_updated_at = v_ahora where id = v_pedido.id;
  end if;
  return v_siguiente;
end;
$$;

revoke all on function private.us164_estado_inicial_linea() from public, anon, authenticated, service_role;
revoke all on function private.us164_proteger_lineas_procesadas() from public, anon, authenticated, service_role;
revoke all on function private.us164_reflejar_estado_pedido() from public, anon, authenticated, service_role;
revoke all on function public.cambiar_estado_linea_cocina(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.cambiar_estado_linea_cocina(uuid, text) to authenticated;

commit;
