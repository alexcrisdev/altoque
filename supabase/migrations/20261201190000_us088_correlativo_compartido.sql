-- US-088: restaurantes que emiten con la misma cuenta DEMO pueden compartir una serie.
create table public.receipt_shared_counters (
  account_key text not null check (length(trim(account_key)) > 0),
  series text not null check (series ~ '^B[A-Z0-9]{3}$'),
  next_number integer not null check (next_number between 1 and 100000000),
  primary key (account_key, series)
);

alter table public.receipt_shared_counters enable row level security;
revoke all on public.receipt_shared_counters from public, anon, authenticated;
grant all on public.receipt_shared_counters to service_role;

alter table public.receipt_series
  add column shared_account_key text,
  add foreign key (shared_account_key, series)
    references public.receipt_shared_counters(account_key, series);

alter table public.receipts
  add column shared_account_key text,
  add foreign key (shared_account_key, series)
    references public.receipt_shared_counters(account_key, series),
  add unique (shared_account_key, series, number);

create or replace function private.reservar_boleta_prueba() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_config public.receipt_series%rowtype;
  v_numero integer;
  v_saldo numeric;
  v_total numeric;
begin
  if new.status <> 'CONFIRMED' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'CONFIRMED' then return new; end if;
  v_saldo := case when new.table_session_id is not null
    then private.saldo_pendiente_sesion(new.table_session_id)
    else private.saldo_pendiente_pedido(new.order_id) end;
  if v_saldo <> 0 then return new; end if;
  select coalesce(sum(amount), 0) into v_total from public.payments
    where restaurant_id = new.restaurant_id and status = 'CONFIRMED'
      and ((new.table_session_id is not null and table_session_id = new.table_session_id)
        or (new.order_id is not null and order_id = new.order_id));
  -- Esta historia solo emite a VARIOS, por importes menores de S/ 700.
  if v_total <= 0 or v_total >= 700 then return new; end if;
  if not exists (select 1 from public.payments
    where restaurant_id = new.restaurant_id and status = 'CONFIRMED'
      and nullif(trim(receipt_email), '') is not null
      and ((new.table_session_id is not null and table_session_id = new.table_session_id)
        or (new.order_id is not null and order_id = new.order_id))) then
    return new;
  end if;
  select * into v_config from public.receipt_series
    where restaurant_id = new.restaurant_id and is_test for update;
  -- Sin configurar la serie se conserva el cobro; no se inventan correlativos.
  if not found then return new; end if;
  if exists (select 1 from public.receipts where restaurant_id = new.restaurant_id
    and ((new.table_session_id is not null and table_session_id = new.table_session_id)
      or (new.order_id is not null and order_id = new.order_id))) then return new; end if;

  v_numero := v_config.next_number;
  if v_config.shared_account_key is not null then
    -- Ambos restaurantes esperan por esta misma fila hasta que termine la reserva.
    select next_number into v_numero from public.receipt_shared_counters
      where account_key = v_config.shared_account_key and series = v_config.series
      for update;
  end if;
  if v_numero is null or v_numero > 99999999 then return new; end if;

  insert into public.receipts(
    restaurant_id, table_session_id, order_id, payment_id, series, number, shared_account_key
  ) values (
    new.restaurant_id, new.table_session_id, new.order_id, new.id,
    v_config.series, v_numero, v_config.shared_account_key
  );

  if v_config.shared_account_key is null then
    update public.receipt_series set next_number = v_numero + 1
      where restaurant_id = new.restaurant_id;
  else
    update public.receipt_shared_counters set next_number = v_numero + 1
      where account_key = v_config.shared_account_key and series = v_config.series;
  end if;
  return new;
end;
$$;

revoke all on function private.reservar_boleta_prueba() from public, anon, authenticated;
