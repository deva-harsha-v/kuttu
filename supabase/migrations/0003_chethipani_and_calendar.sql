-- 0003_chethipani_and_calendar.sql
-- Adds Chethipani (Handwork Counter & Worker Settlement) ledger + RPCs
-- and Pre-Order Delivery Calendar workload view.

-- 1. Chethipani Ledger Table (Append-Only)
create table if not exists chethipani_logs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  entry_type text not null check (entry_type in ('sent', 'settled')),
  blouse_count int not null,
  rate_per_blouse numeric(10,2) not null default 15 check (rate_per_blouse > 0),
  amount numeric(10,2) not null,
  worker_name text,
  note text,
  recorded_at timestamptz not null default now(),
  constraint chethipani_valid_entry check (
    (entry_type = 'sent' and blouse_count > 0 and amount > 0)
    or
    (entry_type = 'settled' and blouse_count <= 0 and amount <= 0 and (blouse_count < 0 or amount < 0))
  )
);

create index if not exists chethipani_logs_shop_recorded_idx
  on chethipani_logs (shop_id, recorded_at desc);

alter table chethipani_logs enable row level security;

-- Append-only RLS: allow SELECT and INSERT scoped to shop_id; disallow UPDATE/DELETE
drop policy if exists tenant_select on chethipani_logs;
create policy tenant_select on chethipani_logs
  for select to authenticated
  using (shop_id = current_shop_id());

drop policy if exists tenant_insert on chethipani_logs;
create policy tenant_insert on chethipani_logs
  for insert to authenticated
  with check (shop_id = current_shop_id());

grant select, insert on table chethipani_logs to authenticated;

-- 2. Chethipani Summary View (IST / Asia/Kolkata)
drop view if exists chethipani_summary;

create view chethipani_summary with (security_invoker = true) as
with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
select
  coalesce(
    sum(l.blouse_count) filter (
      where l.entry_type = 'sent'
        and (l.recorded_at at time zone 'Asia/Kolkata')::date = t.d
    ),
    0
  )::int as today_sent_blouses,
  coalesce(
    sum(l.amount) filter (
      where l.entry_type = 'sent'
        and (l.recorded_at at time zone 'Asia/Kolkata')::date = t.d
    ),
    0
  )::numeric(10,2) as today_sent_amount,
  coalesce(sum(l.blouse_count), 0)::int as outstanding_blouses,
  coalesce(sum(l.amount), 0)::numeric(10,2) as outstanding_amount
from chethipani_logs l
cross join today t;

-- 3. Transactional RPCs for Chethipani
create or replace function send_chethipani(
  p_blouse_count int,
  p_rate_per_blouse numeric default 15,
  p_worker_name text default null,
  p_note text default null
) returns chethipani_logs
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := current_shop_id();
  v_rate numeric(10,2) := round(coalesce(p_rate_per_blouse, 15), 2);
  v_amount numeric(10,2);
  v_row chethipani_logs;
begin
  if v_shop is null then
    raise exception 'No shop for current user';
  end if;
  if p_blouse_count is null or p_blouse_count <= 0 then
    raise exception 'Blouse count must be greater than zero';
  end if;
  if v_rate <= 0 then
    raise exception 'Rate per blouse must be greater than zero';
  end if;

  v_amount := round(p_blouse_count * v_rate, 2);

  insert into chethipani_logs (
    shop_id, entry_type, blouse_count, rate_per_blouse, amount, worker_name, note
  )
  values (
    v_shop,
    'sent',
    p_blouse_count,
    v_rate,
    v_amount,
    nullif(trim(coalesce(p_worker_name, '')), ''),
    nullif(trim(coalesce(p_note, '')), '')
  )
  returning * into v_row;

  return v_row;
end $$;

create or replace function settle_chethipani(
  p_mode text,
  p_blouse_count int default 0,
  p_amount numeric default 0,
  p_rate_per_blouse numeric default 15,
  p_worker_name text default null,
  p_note text default null
) returns chethipani_logs
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := current_shop_id();
  v_out_blouses int;
  v_out_amount numeric(10,2);
  v_delta_blouses int := 0;
  v_delta_amount numeric(10,2) := 0;
  v_rate numeric(10,2) := round(greatest(coalesce(p_rate_per_blouse, 15), 1), 2);
  v_calc_amount numeric(10,2);
  v_row chethipani_logs;
begin
  if v_shop is null then
    raise exception 'No shop for current user';
  end if;

  -- Lock the tenant's shop row to serialize concurrent settlements
  perform 1 from shops where id = v_shop for update;

  select
    coalesce(sum(blouse_count), 0)::int,
    coalesce(sum(amount), 0)::numeric(10,2)
  into v_out_blouses, v_out_amount
  from chethipani_logs
  where shop_id = v_shop;

  if p_mode = 'full_reset' then
    if v_out_blouses <= 0 and v_out_amount <= 0 then
      raise exception 'No outstanding balance to settle';
    end if;
    v_delta_blouses := -greatest(v_out_blouses, 0);
    v_delta_amount := -greatest(v_out_amount, 0);
    if v_delta_blouses < 0 and v_delta_amount < 0 then
      v_rate := round(abs(v_delta_amount) / abs(v_delta_blouses), 2);
      if v_rate <= 0 then
        v_rate := 15;
      end if;
    end if;

  elsif p_mode = 'by_blouses' then
    if p_blouse_count is null or p_blouse_count <= 0 then
      raise exception 'Settled blouse count must be greater than zero';
    end if;
    if v_rate <= 0 then
      raise exception 'Rate per blouse must be greater than zero';
    end if;
    if p_blouse_count > v_out_blouses then
      raise exception 'Settlement exceeds outstanding blouse count';
    end if;

    v_calc_amount := round(p_blouse_count * v_rate, 2);
    if v_calc_amount > v_out_amount then
      raise exception 'Settlement amount exceeds outstanding balance';
    end if;

    v_delta_blouses := -p_blouse_count;
    v_delta_amount := -v_calc_amount;

  elsif p_mode = 'by_amount' then
    v_calc_amount := round(coalesce(p_amount, 0), 2);
    if v_calc_amount <= 0 then
      raise exception 'Settlement amount must be greater than zero';
    end if;
    if v_calc_amount > v_out_amount then
      raise exception 'Settlement amount exceeds outstanding balance';
    end if;

    v_delta_blouses := 0;
    v_delta_amount := -v_calc_amount;

  else
    raise exception 'Invalid settlement mode';
  end if;

  insert into chethipani_logs (
    shop_id, entry_type, blouse_count, rate_per_blouse, amount, worker_name, note
  )
  values (
    v_shop,
    'settled',
    v_delta_blouses,
    v_rate,
    v_delta_amount,
    nullif(trim(coalesce(p_worker_name, '')), ''),
    nullif(trim(coalesce(p_note, '')), '')
  )
  returning * into v_row;

  return v_row;
end $$;

revoke execute on function send_chethipani, settle_chethipani from public, anon;
grant execute on function send_chethipani, settle_chethipani to authenticated;

-- 4. Delivery Calendar Load View (Security Invoker, excludes delivered & archived)
drop view if exists delivery_calendar_load;

create view delivery_calendar_load with (security_invoker = true) as
select
  o.delivery_date,
  count(*)::int as order_count,
  coalesce(sum(o.quantity), 0)::int as total_quantity,
  jsonb_agg(
    jsonb_build_object(
      'id', o.id,
      'order_number', o.order_number,
      'customer_name', c.name,
      'garment_type', o.garment_type,
      'target_group', o.target_group,
      'order_kind', o.order_kind,
      'quantity', o.quantity,
      'status', o.status
    )
    order by o.order_number asc
  ) as orders
from orders o
join customers c on c.id = o.customer_id
where o.status <> 'delivered'
  and not o.archived
group by o.delivery_date;

grant select on chethipani_summary, delivery_calendar_load to authenticated;
notify pgrst, 'reload schema';
