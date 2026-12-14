-- 0006_chethipani_rate_20.sql
-- Updates Chethipani default rate_per_blouse from 15 to 20 for new entries and RPCs
-- without modifying any existing historical ledger rows.

alter table public.chethipani_logs
  alter column rate_per_blouse set default 20;

create or replace function send_chethipani(
  p_blouse_count int,
  p_rate_per_blouse numeric default 20,
  p_worker_name text default null,
  p_note text default null
) returns chethipani_logs
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := current_shop_id();
  v_rate numeric(10,2) := round(coalesce(p_rate_per_blouse, 20), 2);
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
  p_rate_per_blouse numeric default 20,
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
  v_rate numeric(10,2) := round(greatest(coalesce(p_rate_per_blouse, 20), 1), 2);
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
        v_rate := 20;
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

notify pgrst, 'reload schema';
