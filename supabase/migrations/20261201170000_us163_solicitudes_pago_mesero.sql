-- El mesero solo recibe los identificadores necesarios para ubicar la solicitud.
-- Las mismas funciones privadas de US-150 determinan saldo, vigencia y pago en curso.
create function public.listar_solicitudes_pago_mesero(p_restaurante uuid)
returns table (mesa_sesion_id uuid, mesa_numero integer, numero bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.has_role(p_restaurante, array['WAITER']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return query
    select o.table_session_id, m.number, o.daily_number::bigint
    from public.orders o
    join public.dining_tables m on m.id = o.dining_table_id and m.branch_id = o.branch_id
    cross join lateral (select private.us150_saldo_pedido(o) as monto) saldo
    where o.restaurant_id = p_restaurante and o.status = 'PENDING' and o.pago_en_caja_desde is not null
      and o.table_session_id is not null and private.us150_limite_pago(o) > clock_timestamp()
      and private.us150_sesion_vigente(o) and not private.us150_pago_en_curso(o) and saldo.monto > 0
    order by o.pago_en_caja_desde, o.id;
end;
$$;

revoke all on function public.listar_solicitudes_pago_mesero(uuid) from public, anon, authenticated;
grant execute on function public.listar_solicitudes_pago_mesero(uuid) to authenticated;
