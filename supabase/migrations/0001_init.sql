-- 1. Extensions, Tenancy & Helpers
create extension if not exists pg_trgm;

create table shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  next_order_number int not null default 101,
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  shop_id uuid not null references shops(id),
  role text not null default 'owner' check (role in ('owner', 'worker')),
  created_at timestamptz not null default now()
);

create or replace function current_shop_id() returns uuid
language sql stable security definer set search_path = public as $$
  select shop_id from profiles where id = auth.uid()
$$;

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid;
begin
  insert into shops (name)
  values (coalesce(new.raw_user_meta_data->>'shop_name', 'Kuttu Boutique'))
  returning id into v_shop;

  insert into profiles (id, shop_id) values (new.id, v_shop);
  return new;
end $$;

create trigger on_auth_user_created
after insert on auth.users for each row execute function handle_new_user();

-- 2. Core Tables
create table customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  name text not null,
  phone text not null check (phone ~ '^\+91[6-9][0-9]{9}$'),
  notes text,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (shop_id, phone)
);

create table measurements (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  customer_id uuid not null references customers(id) on delete restrict,
  garment_type text not null, -- 'blouse', 'salwar', 'lehenga', 'frock', 'custom'
  specs jsonb not null default '{}'::jsonb,
  fit_notes text,
  updated_at timestamptz not null default now(),
  unique (customer_id, garment_type)
);

create table measurement_versions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  measurement_id uuid not null references measurements(id) on delete cascade,
  specs jsonb not null,
  fit_notes text,
  valid_until timestamptz not null default now()
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  order_number int not null,
  client_request_id uuid not null,
  customer_id uuid not null references customers(id) on delete restrict,
  measurement_id uuid references measurements(id) on delete set null,
  specs_snapshot jsonb not null default '{}'::jsonb,
  garment_type text not null,
  quantity int not null default 1 check (quantity > 0),
  photo_public_ids text[] not null default '{}',
  design_notes text,
  lining_included boolean not null default false,
  delivery_date date not null,
  status text not null default 'pending'
    check (status in ('pending', 'cutting', 'stitching', 'ready', 'delivered')),
  total_amount numeric(10,2) not null default 0 check (total_amount >= 0),
  ready_at timestamptz,
  delivered_at timestamptz,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (shop_id, order_number),
  unique (shop_id, client_request_id)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  order_id uuid not null references orders(id) on delete restrict,
  amount numeric(10,2) not null check (amount > 0),
  type text not null check (type in ('advance', 'balance')),
  note text,
  paid_at timestamptz not null default now()
);

-- 3. Indexes
create index orders_queue_idx on orders (shop_id, status, delivery_date) where not archived;
create index orders_customer_idx on orders (customer_id);
create index payments_order_idx on payments (order_id);
create index customers_name_trgm on customers using gin (name gin_trgm_ops);
create index customers_phone_trgm on customers using gin (phone gin_trgm_ops);

-- 4. Triggers
create or replace function archive_measurement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.specs is distinct from old.specs or new.fit_notes is distinct from old.fit_notes then
    insert into measurement_versions (shop_id, measurement_id, specs, fit_notes)
    values (old.shop_id, old.id, old.specs, old.fit_notes);
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger measurements_versioning
before update on measurements for each row execute function archive_measurement();

create or replace function stamp_status_times() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'ready' and new.ready_at is null then
      new.ready_at := now();
    end if;
    if new.status in ('pending', 'cutting', 'stitching') then
      new.ready_at := null;
    end if;
    if new.status = 'delivered' then
      new.delivered_at := now();
    else
      new.delivered_at := null;
    end if;
  end if;
  return new;
end $$;

create trigger orders_status_times
before update of status on orders for each row execute function stamp_status_times();

-- 5. Row-Level Security
alter table shops enable row level security;
alter table profiles enable row level security;
alter table customers enable row level security;
alter table measurements enable row level security;
alter table measurement_versions enable row level security;
alter table orders enable row level security;
alter table payments enable row level security;

create policy shop_read on shops for select using (id = current_shop_id());
create policy own_profile on profiles for select using (id = auth.uid());

create policy tenant on customers
  for all using (shop_id = current_shop_id())
  with check (shop_id = current_shop_id());

create policy tenant on measurements
  for all using (shop_id = current_shop_id())
  with check (shop_id = current_shop_id());

create policy tenant on orders
  for all using (shop_id = current_shop_id())
  with check (shop_id = current_shop_id());

create policy tenant on payments
  for all using (shop_id = current_shop_id())
  with check (shop_id = current_shop_id());

create policy tenant_read on measurement_versions
  for select using (shop_id = current_shop_id());

-- 6. Atomic RPCs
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
  p_advance numeric
) returns orders
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := current_shop_id();
  v_customer uuid;
  v_measurement uuid;
  v_number int;
  v_order orders;
begin
  if v_shop is null then raise exception 'No shop for current user'; end if;
  if coalesce(p_advance, 0) > p_total_amount then raise exception 'Advance exceeds total'; end if;

  -- Idempotency check
  select * into v_order from orders
  where shop_id = v_shop and client_request_id = p_client_request_id;
  if found then return v_order; end if;

  -- Customer verification or phone upsert
  if p_customer_id is not null then
    select id into v_customer from customers where id = p_customer_id and shop_id = v_shop;
    if v_customer is null then raise exception 'Customer not found'; end if;
  else
    insert into customers (shop_id, name, phone)
    values (v_shop, p_customer_name, p_customer_phone)
    on conflict (shop_id, phone) do update set name = customers.name
    returning id into v_customer;
  end if;

  -- Measurements upsert or lookup
  if p_save_measurements then
    insert into measurements (shop_id, customer_id, garment_type, specs, fit_notes)
    values (v_shop, v_customer, p_garment_type, p_specs, p_fit_notes)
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
    shop_id, order_number, client_request_id, customer_id, measurement_id,
    specs_snapshot, garment_type, quantity, photo_public_ids, design_notes,
    lining_included, delivery_date, total_amount
  )
  values (
    v_shop, v_number, p_client_request_id, v_customer, v_measurement,
    coalesce(p_specs, '{}'::jsonb), p_garment_type, coalesce(p_quantity, 1),
    coalesce(p_photo_public_ids, '{}'), p_design_notes,
    coalesce(p_lining_included, false), p_delivery_date, p_total_amount
  )
  returning * into v_order;

  if coalesce(p_advance, 0) > 0 then
    insert into payments (shop_id, order_id, amount, type)
    values (v_shop, v_order.id, p_advance, 'advance');
  end if;

  return v_order;
end $$;

create or replace function mark_delivered(p_order_id uuid, p_amount_collected numeric default 0)
returns orders
language plpgsql security invoker set search_path = public as $$
declare
  v_order orders;
  v_balance numeric;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.status = 'delivered' then return v_order; end if;

  select v_order.total_amount - coalesce(sum(amount), 0) into v_balance
  from payments where order_id = p_order_id;

  if coalesce(p_amount_collected, 0) > v_balance then
    raise exception 'Collected amount exceeds balance due';
  end if;

  if coalesce(p_amount_collected, 0) > 0 then
    insert into payments (shop_id, order_id, amount, type)
    values (v_order.shop_id, p_order_id, p_amount_collected, 'balance');
  end if;

  update orders set status = 'delivered' where id = p_order_id returning * into v_order;
  return v_order;
end $$;

revoke execute on function create_order, mark_delivered from public, anon;
grant execute on function create_order, mark_delivered to authenticated;

-- 7. IST Dashboard View
create or replace view dashboard_orders with (security_invoker = true) as
with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
select
  o.*,
  c.name as customer_name,
  c.phone as customer_phone,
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
