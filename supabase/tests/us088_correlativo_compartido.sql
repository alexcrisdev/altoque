-- Solo Supabase local. Los pagos y demás datos de prueba se revierten.
begin;

insert into public.restaurants (name, slug)
values ('Prueba US-088 A', 'prueba-us088-serie-a'),
  ('Prueba US-088 B', 'prueba-us088-serie-b'),
  ('Prueba US-088 C', 'prueba-us088-serie-c');

insert into public.receipt_shared_counters (account_key, series, next_number)
values ('nubefact-demo-prueba', 'BBB1', 40);

insert into public.receipt_series (restaurant_id, series, next_number, shared_account_key)
select id, 'BBB1', 1, 'nubefact-demo-prueba' from public.restaurants
where slug in ('prueba-us088-serie-a', 'prueba-us088-serie-b');

insert into public.receipt_series (restaurant_id, series, next_number)
select id, 'BBB2', 10 from public.restaurants where slug = 'prueba-us088-serie-c';

create temporary table casos_boleta as
select n, gen_random_uuid() as pedido_id, r.id as restaurant_id,
  'cs_test_us088compartida' || n as checkout,
  'pi_us088compartida' || n as intento_pago
from generate_series(1, 4) as n
join public.restaurants r on r.slug = case n
  when 2 then 'prueba-us088-serie-b'
  when 4 then 'prueba-us088-serie-c'
  else 'prueba-us088-serie-a' end;

insert into public.branches (restaurant_id, name)
select distinct restaurant_id, 'Mostrador US-088' from casos_boleta;

insert into public.qr_codes (restaurant_id, branch_id, purpose, token_hash)
select b.restaurant_id, b.id, 'TAKEAWAY', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
from public.branches b where restaurant_id in (select restaurant_id from casos_boleta);

insert into public.categories (restaurant_id, name)
select distinct restaurant_id, 'Carta US-088' from casos_boleta;

insert into public.products (restaurant_id, category_id, name, price)
select restaurant_id, id, 'Plato US-088', 15 from public.categories
where restaurant_id in (select restaurant_id from casos_boleta) and name = 'Carta US-088';

insert into public.orders (id, restaurant_id, branch_id, qr_code_id, modality, total, idempotency_key)
select c.pedido_id, c.restaurant_id, q.branch_id, q.id, 'TAKEAWAY', 15, gen_random_uuid()
from casos_boleta c join public.qr_codes q on q.restaurant_id = c.restaurant_id;

insert into public.order_items (order_id, product_id, product_name, quantity, unit_price, subtotal)
select c.pedido_id, p.id, p.name, 1, 15, 15
from casos_boleta c join public.products p on p.restaurant_id = c.restaurant_id and p.name = 'Plato US-088';

grant select on casos_boleta to service_role;
set local role service_role;
do $$
declare
  caso record;
  correo text;
begin
  for caso in select * from casos_boleta order by n loop
    correo := case when caso.n <> 3 then 'boleta@example.test' end;
    perform public.vincular_checkout_stripe(checkout_id, caso.checkout)
      from public.iniciar_checkout_stripe(null, caso.pedido_id);
    perform public.registrar_pago_stripe(caso.checkout, caso.intento_pago, null, caso.pedido_id, 15, correo);
    perform public.registrar_pago_stripe(caso.checkout, caso.intento_pago, null, caso.pedido_id, 15, correo);
  end loop;
end;
$$;
reset role;

do $$
begin
  if (select array_agg(r.number order by c.n)
      from casos_boleta c join public.receipts r on r.order_id = c.pedido_id
      where r.restaurant_id = c.restaurant_id and r.series = 'BBB1'
        and r.shared_account_key = 'nubefact-demo-prueba')
      is distinct from array[40, 41] then
    raise exception 'Los dos restaurantes deben reservar BBB1-40 y BBB1-41, sin reserva para el pago sin correo';
  end if;

  if (select next_number from public.receipt_shared_counters
      where account_key = 'nubefact-demo-prueba' and series = 'BBB1') is distinct from 42 then
    raise exception 'El contador compartido debe avanzar una vez por cada boleta';
  end if;

  if exists (select 1 from public.receipt_series s join casos_boleta c using (restaurant_id)
    where c.n < 4 and s.next_number <> 1) then
    raise exception 'Las reservas compartidas no deben aumentar el contador del restaurante';
  end if;

  if exists (select 1 from casos_boleta c join public.receipts r on r.order_id = c.pedido_id
    where c.n = 3) then
    raise exception 'Un pago sin correo no debe reservar boleta';
  end if;

  if not exists (
    select 1 from casos_boleta c
    join public.receipts r on r.order_id = c.pedido_id and r.restaurant_id = c.restaurant_id
    join public.receipt_series s on s.restaurant_id = c.restaurant_id
    where c.n = 4 and r.series = 'BBB2' and r.number = 10
      and r.shared_account_key is null and s.next_number = 11
  ) then
    raise exception 'Un restaurante independiente debe seguir usando su propio contador';
  end if;
end;
$$;

select 'US-088: correlativo compartido validado en local' as resultado;
rollback;
