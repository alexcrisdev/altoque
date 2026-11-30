-- US-166: n.º de operación también en las capturas del cliente, y ningún n.º repetido entre pagos
-- Yape del mismo restaurante. Migración ADITIVA: no cambia datos viejos ni los checks de payments.
--   1) verificar_pago_captura recibe (opcional) el n.º de operación y lo guarda en payments.reference.
--   2) Trigger en payments: rechaza un Yape con la misma referencia normalizada que otro Yape del
--      restaurante que no esté rechazado (FAILED). Vale para el Yape a mano (US-023) y la captura (US-102).
-- No se revisan los datos existentes: solo se validan los cambios nuevos.
begin;

-- Referencia normalizada para comparar: sin espacios ni guiones, en mayúsculas.
-- Va en public (no en private) porque la usa el índice payments_us166_yape_referencia_idx, y Postgres
-- calcula la expresión del índice con los permisos de QUIEN GUARDA el pago (authenticated vía RLS o
-- service_role): necesitan usar el esquema y ejecutar la función. Es pura: solo limpia texto, no lee
-- tablas ni datos de nadie. Mismo criterio de permisos que las demás: nada para anon.
create function public.us166_referencia_normalizada(p_referencia text)
returns text language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(coalesce(p_referencia, ''), '[[:space:]-]', '', 'g')), '');
$$;
revoke all on function public.us166_referencia_normalizada(text) from public, anon;
grant execute on function public.us166_referencia_normalizada(text) to authenticated, service_role;

-- N.º de operación de una captura: solo dígitos (se quitan espacios y guiones), de 6 a 12.
-- (payments ya rechaza 13 o más dígitos seguidos para no guardar tarjetas; ese check no cambia.)
create function private.us166_numero_operacion(p_numero text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v text := regexp_replace(coalesce(p_numero, ''), '[[:space:]-]', '', 'g');
begin
  if v = '' then return null; end if;
  if v !~ '^[0-9]{6,12}$' then raise exception 'INVALID_OPERATION_NUMBER' using errcode = '22023'; end if;
  return v;
end;
$$;
revoke all on function private.us166_numero_operacion(text) from public, anon, authenticated;

-- Búsqueda rápida de la misma referencia en el restaurante (solo Yape con referencia).
create index payments_us166_yape_referencia_idx on public.payments
  (restaurant_id, public.us166_referencia_normalizada(reference))
  where method = 'YAPE' and reference is not null;

create function private.us166_operacion_unica() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ref text := public.us166_referencia_normalizada(new.reference);
begin
  -- Un pago rechazado no bloquea ni se bloquea.
  if v_ref is null or new.status = 'FAILED' then return new; end if;
  -- Solo cambios nuevos: una fila que no cambia de referencia y ya estaba vigente no se vuelve a revisar.
  if tg_op = 'UPDATE' and public.us166_referencia_normalizada(old.reference) is not distinct from v_ref
     and old.status <> 'FAILED' then
    return new;
  end if;
  -- Dos cajas a la vez con el mismo n.º: la segunda espera y ve la fila de la primera.
  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text || '|' || v_ref, 166));
  if exists (
    select 1 from public.payments p
    where p.restaurant_id = new.restaurant_id
      and p.method = 'YAPE'
      and p.reference is not null
      and p.status <> 'FAILED'
      and p.id <> new.id
      and public.us166_referencia_normalizada(p.reference) = v_ref
  ) then
    raise exception 'OPERACION_DUPLICADA' using errcode = '23505';
  end if;
  return new;
end;
$$;
revoke all on function private.us166_operacion_unica() from public, anon, authenticated, service_role;
create trigger payments_us166_operacion_unica
before insert or update of reference, status on public.payments
for each row when (new.method = 'YAPE' and new.reference is not null)
execute function private.us166_operacion_unica();

-- Nueva firma de verificar_pago_captura con el n.º de operación opcional al final.
-- Parte de la versión de US-106 (20261125045434_us106_segregar_roles_por_panel); US-166 amplía a
-- OWNER y ADMIN, igual que verificar_pago (US-105), porque el admin verifica en Cuentas.
-- Fuera de eso y del n.º de operación, el cuerpo es el mismo de US-106.
-- Se borra la firma vieja en la misma migración para que no queden dos versiones.
drop function public.verificar_pago_captura(uuid, text, numeric, text);

create function public.verificar_pago_captura(
  p_captura_id uuid, p_resultado text, p_monto_recibido numeric, p_motivo text default null,
  p_numero_operacion text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_c public.payment_proofs%rowtype;
  v_pago public.payments%rowtype;
  v_monto numeric;
  v_saldo numeric;
  v_hora timestamptz := now();
  v_numero text;
begin
  select * into v_c from public.payment_proofs where id = p_captura_id;
  if not found then raise exception 'PROOF_NOT_FOUND'; end if;
  if auth.uid() is null or not private.has_role(v_c.restaurant_id, array['CASHIER', 'OWNER', 'ADMIN']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_resultado is null or p_resultado not in ('COMPLETE','OTHER','NOT_RECEIVED') then raise exception 'INVALID_PAYMENT'; end if;
  if p_resultado = 'NOT_RECEIVED' and (p_motivo is null or char_length(btrim(p_motivo)) not between 5 and 120 or p_motivo ~ '[[:cntrl:]]') then
    raise exception 'REJECTION_REASON_REQUIRED';
  end if;
  -- US-166: con «No llegó» no hace falta n.º; si llega, se valida antes de tocar nada.
  if p_resultado <> 'NOT_RECEIVED' then v_numero := private.us166_numero_operacion(p_numero_operacion); end if;
  if v_c.table_session_id is not null then
    perform 1 from public.table_sessions where id = v_c.table_session_id for update;
  else
    perform 1 from public.orders where id = v_c.order_id for update;
  end if;
  select * into v_pago from public.payments where id = v_c.payment_id for update;
  select * into v_c from public.payment_proofs where id = p_captura_id for update;
  if v_c.status <> 'PENDING' or v_pago.status <> 'PENDING' then raise exception 'ALREADY_VERIFIED'; end if;
  if p_resultado <> 'NOT_RECEIVED' then
    -- Mismo orden cuenta -> huella que el registro; protege también dos cuentas distintas.
    perform pg_advisory_xact_lock(hashtextextended(v_c.restaurant_id::text || v_c.image_sha256, 102));
    if exists (select 1 from public.payment_proofs where restaurant_id = v_c.restaurant_id
      and image_sha256 = v_c.image_sha256 and status = 'CONFIRMED' and id <> v_c.id) then
      raise exception 'PROOF_ALREADY_USED';
    end if;
    -- US-166: el n.º repetido se avisa antes que el saldo (el trigger de payments vuelve a revisar).
    if v_numero is not null then
      perform pg_advisory_xact_lock(hashtextextended(v_c.restaurant_id::text || '|' || v_numero, 166));
      if exists (select 1 from public.payments p where p.restaurant_id = v_c.restaurant_id and p.method = 'YAPE'
        and p.reference is not null and p.status <> 'FAILED' and p.id <> v_pago.id
        and public.us166_referencia_normalizada(p.reference) = v_numero) then
        raise exception 'OPERACION_DUPLICADA' using errcode = '23505';
      end if;
    end if;
    v_monto := case when p_resultado = 'COMPLETE' then v_c.declared_amount else p_monto_recibido end;
    if v_monto is null or v_monto <= 0 or v_monto <> round(v_monto,2) then raise exception 'INVALID_PAYMENT'; end if;
    v_saldo := public.saldo_cuenta_online(v_c.table_session_id,v_c.order_id);
    if v_saldo is null or v_saldo <= 0 then raise exception 'NOTHING_TO_PAY'; end if;
    if v_monto > v_saldo then raise exception 'AMOUNT_EXCEEDS_BALANCE'; end if;
  end if;
  update public.payment_proofs set status = case when p_resultado = 'NOT_RECEIVED' then 'NOT_RECEIVED' else 'CONFIRMED' end,
    rejection_reason = case when p_resultado = 'NOT_RECEIVED' then btrim(p_motivo) end,
    verified_by = auth.uid(), verified_at = v_hora where id = v_c.id;
  -- US-166: el n.º va en la misma actualización; el trigger rechaza OPERACION_DUPLICADA.
  update public.payments set status = case when p_resultado = 'NOT_RECEIVED' then 'FAILED' else 'CONFIRMED' end,
    amount = coalesce(v_monto,amount), verified_by = auth.uid(), verified_at = v_hora,
    reference = coalesce(v_numero, reference),
    confirmed_at = case when p_resultado <> 'NOT_RECEIVED' then v_hora end where id = v_pago.id;
  -- Los triggers de US-085/094/097 y boletas siguen siendo los responsables.
  return v_pago.id;
end;
$$;
revoke all on function public.verificar_pago_captura(uuid,text,numeric,text,text) from public,anon;
grant execute on function public.verificar_pago_captura(uuid,text,numeric,text,text) to authenticated;
commit;
