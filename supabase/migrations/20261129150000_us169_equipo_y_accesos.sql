-- US-169 (Fase 1): equipo y accesos.
-- Aditiva: no cambia ni afloja ninguna política existente.
--   1. staff_changes: historial de cambios del personal. Solo OWNER y ADMIN de ese restaurante
--      lo leen; nadie escribe desde el navegador (solo las funciones de abajo).
--   2. Trigger: el restaurante nunca queda sin al menos un OWNER activo.
--   3. Funciones security definer (search_path vacío) para invitar, cambiar rol, desactivar,
--      reactivar y registrar enlaces. Validan auth.uid() y su rol en el restaurante, aplican la
--      regla y escriben el historial en la MISMA transacción. Se llaman con la sesión del
--      usuario (no con la clave de servicio): si la acción del servidor tuviera un error, la
--      base igual rechaza lo que ese usuario no puede hacer.
--   4. equipo_usuario_por_correo y equipo_datos_auth: leen auth.users. Solo service_role
--      (servidor); el navegador no puede llamarlas.

-- 1. Historial ---------------------------------------------------------------------------
create table public.staff_changes (
  id              uuid primary key default gen_random_uuid(),
  restaurant_id   uuid not null references public.restaurants(id) on delete cascade,
  actor_user_id   uuid references public.users(id) on delete set null,
  target_user_id  uuid references public.users(id) on delete set null,
  action          text not null check (action in
                    ('INVITE', 'ADD_EXISTING', 'ROLE_CHANGE', 'DEACTIVATE', 'REACTIVATE', 'RESET_ACCESS')),
  old_role        text check (old_role in ('OWNER', 'ADMIN', 'WAITER', 'KITCHEN', 'CASHIER')),
  new_role        text check (new_role in ('OWNER', 'ADMIN', 'WAITER', 'KITCHEN', 'CASHIER')),
  reason          text check (reason is null or length(reason) between 1 and 200),
  created_at      timestamptz not null default now()
);

create index staff_changes_restaurante_fecha on public.staff_changes (restaurant_id, created_at desc);

alter table public.staff_changes enable row level security;
revoke all on table public.staff_changes from public, anon, authenticated;
grant select on table public.staff_changes to authenticated;

create policy staff_changes_read_admin on public.staff_changes
  for select to authenticated
  using ((select private.has_role(restaurant_id, array['OWNER', 'ADMIN'])));

-- 2. Nunca sin dueño ---------------------------------------------------------------------
-- Se dispara cuando una membresía OWNER activa deja de serlo (se desactiva, cambia de rol o
-- se borra). Bloquea la fila del restaurante para que dos cambios a la vez (dos dueños que se
-- desactivan entre sí) se hagan en fila y el segundo vea el resultado del primero.
create or replace function private.us169_impedir_restaurante_sin_dueno()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner smallint;
begin
  select id into v_owner from public.roles where code = 'OWNER';
  if old.role_id <> v_owner or not old.active then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.active and new.role_id = v_owner and new.restaurant_id = old.restaurant_id then
    return null;
  end if;

  perform 1 from public.restaurants where id = old.restaurant_id for no key update;
  if not found then
    return null; -- el restaurante se está borrando (borrado en cascada): no hay a quién proteger
  end if;

  if not exists (
    select 1 from public.staff_memberships
    where restaurant_id = old.restaurant_id and role_id = v_owner and active
  ) then
    raise exception 'LAST_OWNER' using errcode = '23514';
  end if;
  return null;
end;
$$;

revoke execute on function private.us169_impedir_restaurante_sin_dueno() from public, anon, authenticated;

create trigger staff_memberships_us169_siempre_un_dueno
  after update or delete on public.staff_memberships
  for each row execute function private.us169_impedir_restaurante_sin_dueno();

-- 3. Operaciones del equipo --------------------------------------------------------------
-- Reglas comunes para tocar a otra persona del restaurante:
--   - quien llama es OWNER o ADMIN activo del restaurante;
--   - nadie se cambia a sí mismo (ni el rol ni el estado);
--   - la persona tiene membresía en ESTE restaurante (otro restaurante = no existe);
--   - un ADMIN no toca a quien tenga el rol OWNER en el restaurante.
create or replace function private.us169_validar_cambio(p_restaurante uuid, p_usuario uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or p_restaurante is null or p_usuario is null
     or not (select private.has_role(p_restaurante, array['OWNER', 'ADMIN'])) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_actor = p_usuario then
    raise exception 'SELF_FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.staff_memberships
    where restaurant_id = p_restaurante and user_id = p_usuario
  ) then
    raise exception 'NOT_MEMBER' using errcode = 'P0002';
  end if;
  if not (select private.has_role(p_restaurante, array['OWNER'])) and exists (
    select 1 from public.staff_memberships sm
    join public.roles r on r.id = sm.role_id
    where sm.restaurant_id = p_restaurante and sm.user_id = p_usuario and r.code = 'OWNER'
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function private.us169_validar_cambio(uuid, uuid) from public, anon, authenticated;

-- Agrega a una persona al equipo con un rol (Dueño nunca se invita).
-- p_invitado = true: la cuenta se acaba de crear con un enlace de invitación (INVITE).
-- p_invitado = false: la persona ya tenía cuenta en AlToque (ADD_EXISTING).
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

  select id into v_rol_id from public.roles where code = p_rol;

  -- Si ya tenía perfil (trabaja en otro restaurante), se respeta su nombre.
  insert into public.users (id, full_name) values (p_usuario, v_nombre)
  on conflict (id) do nothing;

  insert into public.staff_memberships (user_id, restaurant_id, role_id, active)
  values (p_usuario, p_restaurante, v_rol_id, true);

  insert into public.staff_changes (restaurant_id, actor_user_id, target_user_id, action, new_role)
  values (p_restaurante, v_actor, p_usuario, case when p_invitado then 'INVITE' else 'ADD_EXISTING' end, p_rol);
end;
$$;

-- Cambia un rol de la persona por otro (Admin, Mesero, Cocina o Caja).
create or replace function public.equipo_cambiar_rol(
  p_restaurante uuid, p_usuario uuid, p_rol_actual text, p_rol_nuevo text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actual smallint;
  v_nuevo  smallint;
begin
  perform private.us169_validar_cambio(p_restaurante, p_usuario);
  if p_rol_nuevo is null or p_rol_nuevo not in ('ADMIN', 'WAITER', 'KITCHEN', 'CASHIER')
     or p_rol_actual is null or p_rol_actual = p_rol_nuevo then
    raise exception 'INVALID_ROLE' using errcode = '22023';
  end if;
  select id into v_actual from public.roles where code = p_rol_actual;
  select id into v_nuevo from public.roles where code = p_rol_nuevo;
  if v_actual is null then
    raise exception 'INVALID_ROLE' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.staff_memberships
    where restaurant_id = p_restaurante and user_id = p_usuario and role_id = v_nuevo
  ) then
    raise exception 'ALREADY_HAS_ROLE' using errcode = '23505';
  end if;

  update public.staff_memberships
  set role_id = v_nuevo
  where restaurant_id = p_restaurante and user_id = p_usuario and role_id = v_actual;
  if not found then
    raise exception 'NOT_MEMBER' using errcode = 'P0002';
  end if;

  insert into public.staff_changes (restaurant_id, actor_user_id, target_user_id, action, old_role, new_role)
  values (p_restaurante, (select auth.uid()), p_usuario, 'ROLE_CHANGE', p_rol_actual, p_rol_nuevo);
end;
$$;

-- Desactiva (p_activo = false) o reactiva (true) a la persona en ESTE restaurante.
-- Al desactivar pierde el acceso en su siguiente página (obtenerSesion solo cuenta membresías activas).
create or replace function public.equipo_cambiar_estado(
  p_restaurante uuid, p_usuario uuid, p_activo boolean, p_motivo text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  perform private.us169_validar_cambio(p_restaurante, p_usuario);
  if p_activo is null or char_length(coalesce(v_motivo, '')) > 200 then
    raise exception 'INVALID_REASON' using errcode = '22023';
  end if;

  update public.staff_memberships
  set active = p_activo
  where restaurant_id = p_restaurante and user_id = p_usuario and active <> p_activo;
  if not found then
    raise exception 'NO_CHANGE' using errcode = '22023';
  end if;

  insert into public.staff_changes (restaurant_id, actor_user_id, target_user_id, action, reason)
  values (p_restaurante, (select auth.uid()), p_usuario,
          case when p_activo then 'REACTIVATE' else 'DEACTIVATE' end, v_motivo);
end;
$$;

-- Registra (y autoriza) un enlace nuevo: invitación otra vez (INVITE) o restablecer acceso
-- (RESET_ACCESS). El servidor la llama ANTES de generar el enlace: si la base dice que no,
-- no se genera nada. El enlace nunca se guarda: solo quién, a quién y cuándo.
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

revoke execute on function public.equipo_agregar_miembro(uuid, uuid, text, text, boolean) from public, anon;
revoke execute on function public.equipo_cambiar_rol(uuid, uuid, text, text) from public, anon;
revoke execute on function public.equipo_cambiar_estado(uuid, uuid, boolean, text) from public, anon;
revoke execute on function public.equipo_registrar_enlace(uuid, uuid, text) from public, anon;
grant execute on function public.equipo_agregar_miembro(uuid, uuid, text, text, boolean) to authenticated;
grant execute on function public.equipo_cambiar_rol(uuid, uuid, text, text) to authenticated;
grant execute on function public.equipo_cambiar_estado(uuid, uuid, boolean, text) to authenticated;
grant execute on function public.equipo_registrar_enlace(uuid, uuid, text) to authenticated;

-- 4. Lecturas de Auth (solo servidor) ----------------------------------------------------
-- ¿Este correo ya tiene cuenta? Devuelve su id o null.
create or replace function public.equipo_usuario_por_correo(p_correo text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from auth.users where lower(email) = lower(btrim(p_correo)) limit 1;
$$;

-- Nombre, correo, último acceso y si aún no entró, SOLO de personas de este restaurante.
-- «pendiente»: nunca entró y no tiene contraseña: invitada que aún no abre su enlace.
-- (Al abrir el enlace, Supabase la deja con sesión y una contraseña interna: ya cuenta como
-- que entró; si no llegó a crear su contraseña, el dueño usa «Restablecer acceso».)
create or replace function public.equipo_datos_auth(p_restaurante uuid)
returns table (user_id uuid, full_name text, email text, last_sign_in_at timestamptz, pendiente boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, p.full_name, u.email::text, u.last_sign_in_at,
         u.last_sign_in_at is null and coalesce(u.encrypted_password, '') = ''
  from auth.users u
  left join public.users p on p.id = u.id
  where u.id in (select sm.user_id from public.staff_memberships sm where sm.restaurant_id = p_restaurante);
$$;

revoke execute on function public.equipo_usuario_por_correo(text) from public, anon, authenticated;
revoke execute on function public.equipo_datos_auth(uuid) from public, anon, authenticated;
grant execute on function public.equipo_usuario_por_correo(text) to service_role;
grant execute on function public.equipo_datos_auth(uuid) to service_role;
