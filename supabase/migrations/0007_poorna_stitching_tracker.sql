-- 0007_poorna_stitching_tracker.sql
-- Adds count-only Poorna (పూర్ణ) Stitching Count Tracker ledger, summary view,
-- append-only triggers/RLS, and transactional RPCs.

-- 1. Poorna Stitching Logs Table (Append-Only, Strictly Count-Only)
create table if not exists public.poorna_stitching_logs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  worker_name text not null default 'Poorna',
  entry_type text not null check (entry_type in ('given', 'settled')),
  lining_count int not null default 0,
  sadha_count int not null default 0,
  note text,
  recorded_at timestamptz not null default now(),
  constraint poorna_valid_entry check (
    (
      entry_type = 'given'
      and lining_count >= 0
      and sadha_count >= 0
      and (lining_count > 0 or sadha_count > 0)
    )
    or
    (
      entry_type = 'settled'
      and lining_count <= 0
      and sadha_count <= 0
      and (lining_count < 0 or sadha_count < 0)
    )
  )
);

create index if not exists poorna_logs_shop_date_idx
  on public.poorna_stitching_logs (shop_id, recorded_at desc);

alter table public.poorna_stitching_logs enable row level security;

-- Append-only RLS: allow SELECT and INSERT scoped to shop_id; disallow UPDATE/DELETE
drop policy if exists poorna_tenant_select on public.poorna_stitching_logs;
create policy poorna_tenant_select on public.poorna_stitching_logs
  for select to authenticated
  using (shop_id = current_shop_id());

drop policy if exists poorna_tenant_insert on public.poorna_stitching_logs;
create policy poorna_tenant_insert on public.poorna_stitching_logs
  for insert to authenticated
  with check (shop_id = current_shop_id());

revoke all on table public.poorna_stitching_logs from public, anon;
revoke update, delete on table public.poorna_stitching_logs from authenticated;
grant select, insert on table public.poorna_stitching_logs to authenticated;

-- Database-side append-only guard against UPDATE or DELETE
create or replace function public.prevent_poorna_logs_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'poorna_stitching_logs is append-only; insert a settled entry instead';
end $$;

drop trigger if exists poorna_logs_immutable on public.poorna_stitching_logs;
create trigger poorna_logs_immutable
before update or delete on public.poorna_stitching_logs
for each row execute function public.prevent_poorna_logs_mutation();

-- 2. Poorna Stitching Summary View (IST / Asia/Kolkata, Security Invoker)
drop view if exists public.poorna_stitching_summary;

create view public.poorna_stitching_summary with (security_invoker = true) as
with today as (select (now() at time zone 'Asia/Kolkata')::date as d)
select
  coalesce(
    sum(l.lining_count) filter (
      where l.entry_type = 'given'
        and (l.recorded_at at time zone 'Asia/Kolkata')::date = t.d
    ),
    0
  )::int as today_lining_count,
  coalesce(
    sum(l.sadha_count) filter (
      where l.entry_type = 'given'
        and (l.recorded_at at time zone 'Asia/Kolkata')::date = t.d
    ),
    0
  )::int as today_sadha_count,
  (
    coalesce(
      sum(l.lining_count) filter (
        where l.entry_type = 'given'
          and (l.recorded_at at time zone 'Asia/Kolkata')::date = t.d
      ),
      0
    )
    + coalesce(
      sum(l.sadha_count) filter (
        where l.entry_type = 'given'
          and (l.recorded_at at time zone 'Asia/Kolkata')::date = t.d
      ),
      0
    )
  )::int as today_total_count,
  coalesce(sum(l.lining_count), 0)::int as total_lining_count,
  coalesce(sum(l.sadha_count), 0)::int as total_sadha_count,
  (
    coalesce(sum(l.lining_count), 0)
    + coalesce(sum(l.sadha_count), 0)
  )::int as grand_total_count
from public.poorna_stitching_logs l
cross join today t;

grant select on public.poorna_stitching_summary to authenticated;

-- Helper: Compute shop summary JSONB inside locked RPC transaction
create or replace function public._poorna_shop_summary(p_shop_id uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with today as (select (now() at time zone 'Asia/Kolkata')::date as d),
  agg as (
    select
      coalesce(
        sum(l.lining_count) filter (
          where l.entry_type = 'given'
            and (l.recorded_at at time zone 'Asia/Kolkata')::date = t.d
        ),
        0
      )::int as today_lining_count,
      coalesce(
        sum(l.sadha_count) filter (
          where l.entry_type = 'given'
            and (l.recorded_at at time zone 'Asia/Kolkata')::date = t.d
        ),
        0
      )::int as today_sadha_count,
      coalesce(sum(l.lining_count), 0)::int as total_lining_count,
      coalesce(sum(l.sadha_count), 0)::int as total_sadha_count
    from public.poorna_stitching_logs l
    cross join today t
    where l.shop_id = p_shop_id
  )
  select jsonb_build_object(
    'today_lining_count', today_lining_count,
    'today_sadha_count', today_sadha_count,
    'today_total_count', (today_lining_count + today_sadha_count),
    'total_lining_count', total_lining_count,
    'total_sadha_count', total_sadha_count,
    'grand_total_count', (total_lining_count + total_sadha_count)
  )
  from agg;
$$;

-- 3. Transactional RPC 1: Record a Given Batch
create or replace function public.give_poorna_blouses(
  p_lining_count int default 0,
  p_sadha_count int default 0,
  p_note text default null,
  p_worker_name text default 'Poorna'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := current_shop_id();
  v_lining int := coalesce(p_lining_count, 0);
  v_sadha int := coalesce(p_sadha_count, 0);
  v_worker text := coalesce(nullif(trim(coalesce(p_worker_name, '')), ''), 'Poorna');
  v_row public.poorna_stitching_logs;
begin
  if v_shop is null then
    raise exception 'No shop for current user';
  end if;
  if v_lining < 0 or v_sadha < 0 then
    raise exception 'Counts cannot be negative';
  end if;
  if v_lining = 0 and v_sadha = 0 then
    raise exception 'Enter at least one lining or sadha blouse';
  end if;

  insert into public.poorna_stitching_logs (
    shop_id, worker_name, entry_type, lining_count, sadha_count, note
  )
  values (
    v_shop,
    v_worker,
    'given',
    v_lining,
    v_sadha,
    nullif(trim(coalesce(p_note, '')), '')
  )
  returning * into v_row;

  return jsonb_build_object(
    'entry', to_jsonb(v_row),
    'summary', public._poorna_shop_summary(v_shop)
  );
end $$;

-- 4. Transactional RPC 2: Settle Specific Counts
create or replace function public.settle_poorna_counts(
  p_lining_count int default 0,
  p_sadha_count int default 0,
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := current_shop_id();
  v_lining int := coalesce(p_lining_count, 0);
  v_sadha int := coalesce(p_sadha_count, 0);
  v_out_lining int;
  v_out_sadha int;
  v_row public.poorna_stitching_logs;
begin
  if v_shop is null then
    raise exception 'No shop for current user';
  end if;
  if v_lining < 0 or v_sadha < 0 then
    raise exception 'Deduction counts cannot be negative';
  end if;
  if v_lining = 0 and v_sadha = 0 then
    raise exception 'Enter at least one blouse count to subtract';
  end if;

  -- Serialize concurrent settlements for this shop
  perform 1 from public.shops where id = v_shop for update;

  select
    coalesce(sum(lining_count), 0)::int,
    coalesce(sum(sadha_count), 0)::int
  into v_out_lining, v_out_sadha
  from public.poorna_stitching_logs
  where shop_id = v_shop;

  if v_lining > v_out_lining then
    raise exception 'Lining deduction exceeds outstanding lining count';
  end if;
  if v_sadha > v_out_sadha then
    raise exception 'Sadha deduction exceeds outstanding sadha count';
  end if;

  insert into public.poorna_stitching_logs (
    shop_id, worker_name, entry_type, lining_count, sadha_count, note
  )
  values (
    v_shop,
    'Poorna',
    'settled',
    -v_lining,
    -v_sadha,
    nullif(trim(coalesce(p_note, '')), '')
  )
  returning * into v_row;

  return jsonb_build_object(
    'entry', to_jsonb(v_row),
    'summary', public._poorna_shop_summary(v_shop)
  );
end $$;

-- 5. Transactional RPC 3: Reset All Outstanding Counts to Zero
create or replace function public.reset_poorna_counts(
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := current_shop_id();
  v_out_lining int;
  v_out_sadha int;
  v_row public.poorna_stitching_logs;
begin
  if v_shop is null then
    raise exception 'No shop for current user';
  end if;

  -- Serialize concurrent resets/settlements for this shop
  perform 1 from public.shops where id = v_shop for update;

  select
    coalesce(sum(lining_count), 0)::int,
    coalesce(sum(sadha_count), 0)::int
  into v_out_lining, v_out_sadha
  from public.poorna_stitching_logs
  where shop_id = v_shop;

  if v_out_lining <= 0 and v_out_sadha <= 0 then
    raise exception 'No outstanding blouse counts to reset';
  end if;

  insert into public.poorna_stitching_logs (
    shop_id, worker_name, entry_type, lining_count, sadha_count, note
  )
  values (
    v_shop,
    'Poorna',
    'settled',
    -greatest(v_out_lining, 0),
    -greatest(v_out_sadha, 0),
    nullif(trim(coalesce(p_note, '')), '')
  )
  returning * into v_row;

  return jsonb_build_object(
    'entry', to_jsonb(v_row),
    'summary', public._poorna_shop_summary(v_shop)
  );
end $$;

revoke execute on function
  public._poorna_shop_summary(uuid),
  public.give_poorna_blouses(int, int, text, text),
  public.settle_poorna_counts(int, int, text),
  public.reset_poorna_counts(text)
from public, anon;

grant execute on function
  public.give_poorna_blouses(int, int, text, text),
  public.settle_poorna_counts(int, int, text),
  public.reset_poorna_counts(text)
to authenticated;

notify pgrst, 'reload schema';
