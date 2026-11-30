import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const local = !!url && ["127.0.0.1", "localhost"].includes(new URL(url).hostname);

describe.skipIf(!local)("US-164 · backfill de una cuenta cerrada", () => {
  it("conserva el plato entregado y vuelve a protegerlo", () => {
    const migracion = readFileSync("supabase/migrations/20261130150100_us164_estado_por_linea.sql", "utf8");
    const backfill = migracion.match(/alter table public\.order_items disable trigger order_items_impedir_cuenta_cerrada;[\s\S]*?alter table public\.order_items enable trigger order_items_impedir_cuenta_cerrada;/)?.[0];
    expect(backfill).toBeDefined();

    // Solo el contenedor de Supabase local. El pedido y la reproducción del
    // backfill quedan dentro de una transacción que siempre se revierte.
    const resultado = spawnSync("docker", ["exec", "-i", "supabase_db_altoque", "psql", "-U", "postgres", "-d", "postgres", "-X", "-v", "ON_ERROR_STOP=1"], {
      encoding: "utf8",
      input: `
begin;
set constraints all immediate;
create temporary table pedido_regresion (id uuid) on commit drop;
with pedido as (
  insert into public.orders (restaurant_id, branch_id, qr_code_id, modality, source, status, total, idempotency_key)
  select q.restaurant_id, q.branch_id, q.id, 'TAKEAWAY', 'QR', 'PENDING', 10, gen_random_uuid()
  from public.qr_codes q where q.purpose = 'TAKEAWAY' and q.active limit 1 returning id
)
insert into pedido_regresion select id from pedido;
insert into public.order_items (order_id, product_id, product_name, quantity, unit_price, subtotal)
select o.id, p.id, p.name, 1, 10, 10 from pedido_regresion r join public.orders o on o.id = r.id
join public.products p on p.restaurant_id = o.restaurant_id where p.requires_preparation limit 1;
update public.orders set status = 'DELIVERED' where id in (select id from pedido_regresion);
-- Recrea una línea anterior al backfill. El cierre se registra a continuación.
update public.order_items set status = 'PENDING', ready_at = null, delivered_at = null
where order_id in (select id from pedido_regresion);
insert into public.account_closures (restaurant_id, order_id, kind, consumption, paid, balance, closed_by)
select o.restaurant_id, o.id, 'ORDINARY', 10, 10, 0, m.user_id
from pedido_regresion r join public.orders o on o.id = r.id
join public.staff_memberships m on m.restaurant_id = o.restaurant_id
join public.roles rol on rol.id = m.role_id where rol.code = 'CASHIER' and m.active limit 1;
do $$
begin
  if not exists (select 1 from public.account_closures where order_id in (select id from pedido_regresion)) then
    raise exception 'No se creó la cuenta cerrada de prueba';
  end if;
  begin
    update public.order_items set status = 'PENDING' where order_id in (select id from pedido_regresion);
    raise exception 'La protección debió impedir el cambio';
  exception when others then
    if sqlerrm <> 'ACCOUNT_CLOSED' then raise; end if;
  end;
end $$;
-- El cambio de estado del pedido entero debe seguir funcionando con la
-- cuenta cerrada, incluso si quedan líneas históricas por actualizar.
update public.orders set status = 'READY' where id in (select id from pedido_regresion);
update public.orders set status = 'DELIVERED' where id in (select id from pedido_regresion);
${backfill}
do $$
begin
  if not exists (select 1 from public.order_items where order_id in (select id from pedido_regresion)
    and status = 'DELIVERED' and ready_at is not null and delivered_at is not null) then
    raise exception 'El backfill no recuperó el estado entregado';
  end if;
  begin
    update public.order_items set status = 'DELIVERED' where order_id in (select id from pedido_regresion);
    raise exception 'La protección quedó deshabilitada';
  exception when others then
    if sqlerrm <> 'ACCOUNT_CLOSED' then raise; end if;
  end;
end $$;
rollback;
`,
    });
    expect(resultado.error).toBeUndefined();
    expect(resultado.status, resultado.stderr).toBe(0);
  });
});
