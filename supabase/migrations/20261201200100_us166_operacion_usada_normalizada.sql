-- US-166 (corrección de la revisión del Sprint 12): el verificador de Yape con IA preguntaba si el
-- n.º de operación ya estaba usado comparando el texto EXACTO (`reference = numero`). La regla de la
-- base (us166_referencia_normalizada, migración 20261129120000) ignora espacios, guiones y
-- mayúsculas: «1234-5678» guardado a mano no coincidía con «12345678» leído por la IA y el
-- verificador decía «no repetido» aunque la base luego lo rechazara.
-- Aditiva y de SOLO LECTURA: una función nueva que compara con la misma normalización.
--   - Solo CASHIER, OWNER o ADMIN de ese restaurante (los roles del verificador).
--   - Cuenta pagos YAPE que no estén FAILED; opcionalmente excluye un pago (el que se verifica).
--   - Devuelve solo sí/no: no expone datos del pago.

create function public.us166_operacion_usada(p_restaurante uuid, p_numero text, p_excluir uuid default null)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ref text := public.us166_referencia_normalizada(p_numero);
begin
  if (select auth.uid()) is null or p_restaurante is null
     or not (select private.has_role(p_restaurante, array['CASHIER', 'OWNER', 'ADMIN'])) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_ref is null then
    return false;
  end if;
  -- Mismas condiciones que el índice parcial payments_us166_yape_referencia_idx (usa el índice).
  return exists (
    select 1 from public.payments p
    where p.restaurant_id = p_restaurante
      and p.method = 'YAPE'
      and p.reference is not null
      and public.us166_referencia_normalizada(p.reference) = v_ref
      and p.status <> 'FAILED'
      and (p_excluir is null or p.id <> p_excluir)
  );
end;
$$;

revoke all on function public.us166_operacion_usada(uuid, text, uuid) from public, anon;
grant execute on function public.us166_operacion_usada(uuid, text, uuid) to authenticated;
