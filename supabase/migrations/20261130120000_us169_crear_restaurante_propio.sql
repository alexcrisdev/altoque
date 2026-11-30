-- US-169 (Fase 2): «Crear mi restaurante». Aditiva: una función nueva, sin tocar tablas ni políticas.
-- Un dueño nuevo (con sesión, por ejemplo después de entrar con Google) crea en UNA transacción:
-- el restaurante (slug único), su local principal, las 10 categorías estándar (las crea el trigger
-- de US-148 al insertar el restaurante), su perfil en public.users si falta y su membresía OWNER.
-- Solo si esa cuenta aún no pertenece a ningún restaurante (evita abusos y que alguien la use para
-- meterse en un restaurante ajeno: la función nunca recibe un restaurante existente).
-- security definer + search_path vacío; solo authenticated; valida auth.uid().

create or replace function public.crear_restaurante_propio(p_nombre text, p_local text, p_nombre_persona text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_usuario uuid := (select auth.uid());
  v_nombre  text := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_local   text := regexp_replace(btrim(coalesce(p_local, '')), '\s+', ' ', 'g');
  v_persona text := regexp_replace(btrim(coalesce(p_nombre_persona, '')), '\s+', ' ', 'g');
  v_base    text;
  v_slug    text;
  v_rest    uuid;
  v_owner   smallint;
begin
  if v_usuario is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(v_nombre) not between 2 and 80 then
    raise exception 'INVALID_RESTAURANT_NAME' using errcode = '22023';
  end if;
  if char_length(v_local) not between 2 and 60 then
    raise exception 'INVALID_BRANCH_NAME' using errcode = '22023';
  end if;
  if char_length(v_persona) not between 2 and 80 then
    raise exception 'INVALID_NAME' using errcode = '22023';
  end if;

  -- Dos pedidos a la vez de la misma cuenta se hacen en fila (no crea dos restaurantes).
  perform pg_advisory_xact_lock(hashtextextended('us169:crear_restaurante:' || v_usuario::text, 0));
  if exists (select 1 from public.staff_memberships where user_id = v_usuario) then
    raise exception 'ALREADY_HAS_RESTAURANT' using errcode = '23505';
  end if;

  -- Slug: minúsculas sin tildes, solo letras, números y guiones (máx. 40). Si ya existe, sufijo al azar.
  v_base := lower(translate(v_nombre, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'));
  v_base := btrim(regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'), '-');
  v_base := btrim(left(v_base, 40), '-');
  if v_base = '' then v_base := 'restaurante'; end if;
  v_slug := v_base;
  while exists (select 1 from public.restaurants where slug = v_slug) loop
    v_slug := v_base || '-' || substr(md5(gen_random_uuid()::text), 1, 6);
  end loop;

  insert into public.restaurants (name, slug) values (v_nombre, v_slug) returning id into v_rest;
  insert into public.branches (restaurant_id, name) values (v_rest, v_local);

  -- Si ya tenía perfil, se respeta su nombre.
  insert into public.users (id, full_name) values (v_usuario, v_persona) on conflict (id) do nothing;

  select id into v_owner from public.roles where code = 'OWNER';
  insert into public.staff_memberships (user_id, restaurant_id, role_id, active) values (v_usuario, v_rest, v_owner, true);

  return v_rest;
end;
$$;

revoke execute on function public.crear_restaurante_propio(text, text, text) from public, anon;
grant execute on function public.crear_restaurante_propio(text, text, text) to authenticated;
