-- 0002_multi_garment_and_templates.sql
-- Incremental migration for Customer Onboarding, Multi-Garment Orders,
-- Categorized Photos, and Extended Templates.

-- 1. Customers additions
alter table customers
  add column if not exists preferred_language text not null default 'te'
    check (preferred_language in ('te', 'en')),
  add column if not exists avatar_public_id text;

-- 2. Orders additions
alter table orders
  add column if not exists order_kind text not null default 'new_cloth'
    check (order_kind in ('new_cloth', 'alteration')),
  add column if not exists target_group text not null default 'women'
    check (target_group in ('women', 'men', 'kids')),
  add column if not exists start_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  add column if not exists unit_price numeric(10,2) not null default 0 check (unit_price >= 0),
  add column if not exists categorized_photos jsonb not null default '{"cloth": [], "design": [], "measurement_ref": []}'::jsonb,
  add column if not exists order_group_id uuid;

create index if not exists orders_group_idx on orders (shop_id, order_group_id)
  where order_group_id is not null;

-- 3. Replace single-item create_order RPC with extended parameters
drop function if exists create_order(
  uuid, uuid, text, text, text, jsonb, text, boolean, int, text, text[], boolean, date, numeric, numeric
);

create or replace function create_order(
  p_client_request_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_garment_type text,
  p_specs jsonb,
  p_fit_notes text,
  p_save_measurements boolean,
  p_quantity int,
  p_design_notes text,
  p_photo_public_ids text[],
  p_lining_included boolean,
  p_delivery_date date,
  p_total_amount numeric,
  p_advance numeric,
  p_order_kind text default 'new_cloth',
  p_target_group text default 'women',
  p_start_date date default null,
  p_unit_price numeric default 0,
  p_categorized_photos jsonb default '{"cloth": [], "design": [], "measurement_ref": []}'::jsonb,
  p_order_group_id uuid default null,
  p_customer_language text default 'te',
  p_customer_avatar text default null
) returns orders
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := current_shop_id();
  v_customer uuid;
  v_measurement uuid;
  v_number int;
  v_order orders;
  v_qty int := greatest(coalesce(p_quantity, 1), 1);
  v_unit numeric(10,2) := coalesce(p_unit_price, 0);
  v_total numeric(10,2);
  v_start date := coalesce(p_start_date, (now() at time zone 'Asia/Kolkata')::date);
  v_lang text := case when p_customer_language in ('te', 'en') then p_customer_language else 'te' end;
  v_kind text := case when p_order_kind in ('new_cloth', 'alteration') then p_order_kind else 'new_cloth' end;
  v_target text := case when p_target_group in ('women', 'men', 'kids') then p_target_group else 'women' end;
begin
  if v_shop is null then raise exception 'No shop for current user'; end if;

  if v_unit > 0 then
    v_total := round(v_unit * v_qty, 2);
  else
    v_total := coalesce(p_total_amount, 0);
    if v_qty > 0 and v_total > 0 then
      v_unit := round(v_total / v_qty, 2);
    end if;
  end if;

  if coalesce(p_advance, 0) > v_total then
    raise exception 'Advance exceeds total';
  end if;

  -- Idempotency check
  select * into v_order from orders
  where shop_id = v_shop and client_request_id = p_client_request_id;
  if found then return v_order; end if;

  -- Customer verification or phone upsert
  if p_customer_id is not null then
    select id into v_customer from customers where id = p_customer_id and shop_id = v_shop;
    if v_customer is null then raise exception 'Customer not found'; end if;
  else
    insert into customers (shop_id, name, phone, preferred_language, avatar_public_id)
    values (v_shop, p_customer_name, p_customer_phone, v_lang, p_customer_avatar)
    on conflict (shop_id, phone) do update
      set preferred_language = coalesce(excluded.preferred_language, customers.preferred_language),
          avatar_public_id = coalesce(excluded.avatar_public_id, customers.avatar_public_id)
    returning id into v_customer;
  end if;

  -- Measurements upsert or lookup
  if p_save_measurements then
    insert into measurements (shop_id, customer_id, garment_type, specs, fit_notes)
    values (v_shop, v_customer, p_garment_type, coalesce(p_specs, '{}'::jsonb), p_fit_notes)
    on conflict (customer_id, garment_type)
    do update set specs = excluded.specs, fit_notes = excluded.fit_notes
    returning id into v_measurement;
  else
    select id into v_measurement from measurements
    where customer_id = v_customer and garment_type = p_garment_type;
  end if;

  -- Per-shop row-locked order number increment
  update shops set next_order_number = next_order_number + 1
  where id = v_shop
  returning next_order_number - 1 into v_number;

  insert into orders (
    shop_id, order_number, client_request_id, order_group_id, customer_id, measurement_id,
    specs_snapshot, garment_type, order_kind, target_group, quantity, unit_price,
    photo_public_ids, categorized_photos, design_notes, lining_included,
    start_date, delivery_date, total_amount
  )
  values (
    v_shop, v_number, p_client_request_id, p_order_group_id, v_customer, v_measurement,
    coalesce(p_specs, '{}'::jsonb), p_garment_type, v_kind, v_target, v_qty, v_unit,
    coalesce(p_photo_public_ids, '{}'),
    coalesce(p_categorized_photos, '{"cloth": [], "design": [], "measurement_ref": []}'::jsonb),
    p_design_notes, coalesce(p_lining_included, false),
    v_start, p_delivery_date, v_total
  )
  returning * into v_order;

  if coalesce(p_advance, 0) > 0 then
    insert into payments (shop_id, order_id, amount, type)
    values (v_shop, v_order.id, p_advance, 'advance');
  end if;

  return v_order;
end $$;

-- 4. Atomic Multi-Garment Order RPC
create or replace function create_multi_order(
  p_order_group_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_language text default 'te',
  p_customer_avatar text default null,
  p_start_date date default null,
  p_delivery_date date default null,
  p_advance numeric default 0,
  p_items jsonb default '[]'::jsonb
) returns setof orders
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := current_shop_id();
  v_customer uuid;
  v_lang text := case when p_customer_language in ('te', 'en') then p_customer_language else 'te' end;
  v_start date := coalesce(p_start_date, (now() at time zone 'Asia/Kolkata')::date);
  v_delivery date := coalesce(p_delivery_date, v_start + 3);
  v_grand_total numeric(10,2) := 0;
  v_remaining_adv numeric(10,2) := coalesce(p_advance, 0);
  v_item jsonb;
  v_req_id uuid;
  v_existing orders;
  v_garment text;
  v_kind text;
  v_target text;
  v_qty int;
  v_unit numeric(10,2);
  v_item_total numeric(10,2);
  v_item_adv numeric(10,2);
  v_specs jsonb;
  v_fit_notes text;
  v_save_meas boolean;
  v_measurement uuid;
  v_number int;
  v_photo_ids text[];
  v_cat_photos jsonb;
  v_order orders;
begin
  if v_shop is null then raise exception 'No shop for current user'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one garment item is required';
  end if;

  -- Idempotency check on group id
  if p_order_group_id is not null and exists (
    select 1 from orders where shop_id = v_shop and order_group_id = p_order_group_id
  ) then
    return query
      select * from orders
      where shop_id = v_shop and order_group_id = p_order_group_id
      order by order_number asc;
    return;
  end if;

  -- Validate grand total before inserting
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest(coalesce((v_item->>'quantity')::int, 1), 1);
    v_unit := greatest(coalesce((v_item->>'unit_price')::numeric, 0), 0);
    v_grand_total := v_grand_total + round(v_unit * v_qty, 2);
  end loop;

  if v_remaining_adv > v_grand_total then
    raise exception 'Advance exceeds total';
  end if;

  -- Customer lookup or upsert
  if p_customer_id is not null then
    select id into v_customer from customers where id = p_customer_id and shop_id = v_shop;
    if v_customer is null then raise exception 'Customer not found'; end if;
  else
    insert into customers (shop_id, name, phone, preferred_language, avatar_public_id)
    values (v_shop, p_customer_name, p_customer_phone, v_lang, p_customer_avatar)
    on conflict (shop_id, phone) do update
      set preferred_language = coalesce(excluded.preferred_language, customers.preferred_language),
          avatar_public_id = coalesce(excluded.avatar_public_id, customers.avatar_public_id)
    returning id into v_customer;
  end if;

  -- Create each garment slip atomically
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_req_id := coalesce((v_item->>'client_request_id')::uuid, gen_random_uuid());

    select * into v_existing from orders
    where shop_id = v_shop and client_request_id = v_req_id;
    if found then
      return next v_existing;
      continue;
    end if;

    v_garment := coalesce(v_item->>'garment_type', 'blouse');
    v_kind := case when (v_item->>'order_kind') in ('new_cloth', 'alteration') then v_item->>'order_kind' else 'new_cloth' end;
    v_target := case when (v_item->>'target_group') in ('women', 'men', 'kids') then v_item->>'target_group' else 'women' end;
    v_qty := greatest(coalesce((v_item->>'quantity')::int, 1), 1);
    v_unit := greatest(coalesce((v_item->>'unit_price')::numeric, 0), 0);
    v_item_total := round(v_unit * v_qty, 2);
    v_specs := coalesce(v_item->'specs', '{}'::jsonb);
    v_fit_notes := nullif(v_item->>'fit_notes', '');
    v_save_meas := coalesce((v_item->>'save_measurements')::boolean, true);
    v_cat_photos := coalesce(
      v_item->'categorized_photos',
      '{"cloth": [], "design": [], "measurement_ref": []}'::jsonb
    );

    select coalesce(array_agg(t.val), '{}') into v_photo_ids
    from jsonb_array_elements_text(
      coalesce(v_item->'photo_public_ids', '[]'::jsonb)
    ) as t(val);

    if v_save_meas and jsonb_typeof(v_specs) = 'object' and v_specs <> '{}'::jsonb then
      insert into measurements (shop_id, customer_id, garment_type, specs, fit_notes)
      values (v_shop, v_customer, v_garment, v_specs, v_fit_notes)
      on conflict (customer_id, garment_type)
      do update set specs = excluded.specs, fit_notes = excluded.fit_notes
      returning id into v_measurement;
    else
      select id into v_measurement from measurements
      where customer_id = v_customer and garment_type = v_garment;
    end if;

    update shops set next_order_number = next_order_number + 1
    where id = v_shop
    returning next_order_number - 1 into v_number;

    insert into orders (
      shop_id, order_number, client_request_id, order_group_id, customer_id, measurement_id,
      specs_snapshot, garment_type, order_kind, target_group, quantity, unit_price,
      photo_public_ids, categorized_photos, design_notes, lining_included,
      start_date, delivery_date, total_amount
    )
    values (
      v_shop, v_number, v_req_id, p_order_group_id, v_customer, v_measurement,
      v_specs, v_garment, v_kind, v_target, v_qty, v_unit,
      v_photo_ids, v_cat_photos, nullif(v_item->>'design_notes', ''),
      coalesce((v_item->>'lining_included')::boolean, false),
      v_start, v_delivery, v_item_total
    )
    returning * into v_order;

    if v_remaining_adv > 0 and v_item_total > 0 then
      v_item_adv := least(v_remaining_adv, v_item_total);
      v_remaining_adv := v_remaining_adv - v_item_adv;
      insert into payments (shop_id, order_id, amount, type)
      values (v_shop, v_order.id, v_item_adv, 'advance');
    end if;

    return next v_order;
  end loop;

  return;
end $$;

revoke execute on function create_order, create_multi_order from public, anon;
grant execute on function create_order, create_multi_order to authenticated;

-- 5. Recreate IST Dashboard View with new columns & customer_language / avatar
drop view if exists dashboard_orders;

create view dashboard_orders with (security_invoker = true) as
with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
select
  o.*,
  c.name as customer_name,
  c.phone as customer_phone,
  c.preferred_language as customer_language,
  c.avatar_public_id as customer_avatar,
  coalesce(p.total_paid, 0) as total_paid,
  o.total_amount - coalesce(p.total_paid, 0) as balance_due,
  case
    when o.status = 'ready' then 'ready'
    when o.delivery_date < t.d then 'overdue'
    when o.delivery_date = t.d then 'today'
    when o.delivery_date <= t.d + 7 then 'upcoming'
    else 'later'
  end as bucket
from orders o
cross join today t
join customers c on c.id = o.customer_id
left join (
  select order_id, sum(amount) as total_paid
  from payments
  group by order_id
) p on p.order_id = o.id
where o.status <> 'delivered' and not o.archived;
