-- US-169 (corrección de la revisión del Sprint 12): evitar que un dueño o admin se quede con una
-- cuenta ajena. Antes, quien invitaba podía agregar a su equipo una cuenta que YA existía (sin que
-- esa persona aceptara) y luego, con «Restablecer acceso», obtener un enlace para ponerle contraseña
-- y entrar como ella (con sus roles en otros restaurantes).
-- Aditiva: misma firma, mismos permisos. No cambia crear_restaurante_propio ni el login con Google.
--   1. equipo_registrar_enlace (INVITE y RESET_ACCESS): solo si la persona pertenece ÚNICAMENTE a
--      este restaurante y no es OWNER en ninguno. Si no, FORBIDDEN (sin decir por qué ni dónde).
--   2. equipo_agregar_miembro: la base tampoco agrega cuentas que ya existen; solo la cuenta recién
--      creada por la invitación (nunca inició sesión y no tiene membresías). El servidor ya no lo
--      intenta, pero la función se puede llamar directo con la sesión del navegador.

-- 1. Enlaces solo para personal propio ------------------------------------------------------
create or replace function public.equipo_registrar_enlace(
  p_restaurante uuid, p_usuario uuid, p_accion text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.us169_validar_cambio(p_restaurante, p_usuario);
  if p_accion is null or p_accion not in ('INVITE', 'RESET_ACCESS') then
    raise exception 'INVALID_ACTION' using errcode = '22023';
  end if;
  -- Personal propio: ninguna membresía (activa o no) en otro restaurante y nunca OWNER.
  if exists (
    select 1 from public.staff_memberships sm
    join public.roles r on r.id = sm.role_id
    where sm.user_id = p_usuario and (sm.restaurant_id <> p_restaurante or r.code = 'OWNER')
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.staff_memberships
    where restaurant_id = p_restaurante and user_id = p_usuario and active
  ) then
    raise exception 'INACTIVE' using errcode = '22023';
  end if;

  insert into public.staff_changes (restaurant_id, actor_user_id, target_user_id, action)
  values (p_restaurante, (select auth.uid()), p_usuario, p_accion);
end;
$$;

-- 2. Solo se agregan cuentas recién invitadas ------------------------------------------------
create or replace function public.equipo_agregar_miembro(
  p_restaurante uuid, p_usuario uuid, p_nombre text, p_rol text, p_invitado boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor  uuid := (select auth.uid());
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_rol_id smallint;
begin
  if v_actor is null or p_restaurante is null or p_usuario is null or p_invitado is null
     or not (select private.has_role(p_restaurante, array['OWNER', 'ADMIN'])) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_actor = p_usuario then
    raise exception 'SELF_FORBIDDEN' using errcode = '42501';
  end if;
  if p_rol is null or p_rol not in ('ADMIN', 'WAITER', 'KITCHEN', 'CASHIER') then
    raise exception 'INVALID_ROLE' using errcode = '22023';
  end if;
  if char_length(v_nombre) not between 2 and 80 then
    raise exception 'INVALID_NAME' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_usuario) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.staff_memberships where restaurant_id = p_restaurante and user_id = p_usuario
  ) then
    raise exception 'ALREADY_MEMBER' using errcode = '23505';
  end if;
  -- Cuenta que ya existía (inició sesión alguna vez o trabaja en otro restaurante): no se agrega.
  if not p_invitado
     or exists (select 1 from auth.users where id = p_usuario and last_sign_in_at is not null)
     or exists (select 1 from public.staff_memberships where user_id = p_usuario) then
    raise exception 'ACCOUNT_EXISTS' using errcode = '42501';
  end if;

  select id into v_rol_id from public.roles where code = p_rol;

  insert into public.users (id, full_name) values (p_usuario, v_nombre)
  on conflict (id) do nothing;

  insert into public.staff_memberships (user_id, restaurant_id, role_id, active)
  values (p_usuario, p_restaurante, v_rol_id, true);

  insert into public.staff_changes (restaurant_id, actor_user_id, target_user_id, action, new_role)
  values (p_restaurante, v_actor, p_usuario, 'INVITE', p_rol);
end;
$$;

revoke execute on function public.equipo_agregar_miembro(uuid, uuid, text, text, boolean) from public, anon;
revoke execute on function public.equipo_registrar_enlace(uuid, uuid, text) from public, anon;
grant execute on function public.equipo_agregar_miembro(uuid, uuid, text, text, boolean) to authenticated;
grant execute on function public.equipo_registrar_enlace(uuid, uuid, text) to authenticated;
