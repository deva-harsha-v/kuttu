-- 0005_ensure_shop_profile.sql
-- Ensures every authenticated user has a shop + profile row (backfilling any
-- accounts created before 0001_init.sql) and ensures table/view grants for authenticated.

-- 1. Re-ensure auth trigger for future sign-ups
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users for each row execute function handle_new_user();

-- 2. Backfill any existing auth.users missing a profile/shop
do $$
declare
  r record;
  v_shop uuid;
begin
  for r in
    select
      u.id,
      coalesce(nullif(trim(u.raw_user_meta_data->>'shop_name'), ''), 'Kuttu Boutique') as shop_name
    from auth.users u
    left join public.profiles p on p.id = u.id
    where p.id is null
  loop
    insert into public.shops (name) values (r.shop_name) returning id into v_shop;
    insert into public.profiles (id, shop_id)
    values (r.id, v_shop)
    on conflict (id) do nothing;
  end loop;
end $$;

-- 3. Self-healing RPC to provision a shop/profile on demand if missing
create or replace function ensure_shop_profile() returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_shop uuid;
  v_shop_name text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select shop_id into v_shop from profiles where id = v_uid;
  if v_shop is not null then
    return v_shop;
  end if;

  select coalesce(nullif(trim(raw_user_meta_data->>'shop_name'), ''), 'Kuttu Boutique')
  into v_shop_name
  from auth.users
  where id = v_uid;

  insert into shops (name)
  values (coalesce(v_shop_name, 'Kuttu Boutique'))
  returning id into v_shop;

  insert into profiles (id, shop_id)
  values (v_uid, v_shop)
  on conflict (id) do update set shop_id = profiles.shop_id
  returning shop_id into v_shop;

  return v_shop;
end $$;

revoke execute on function ensure_shop_profile() from public, anon;
grant execute on function ensure_shop_profile() to authenticated;

-- 4. Ensure schema & table/view grants for authenticated (RLS enforces tenant isolation)
grant usage on schema public to authenticated;
grant select on table public.shops, public.profiles, public.measurement_versions to authenticated;
grant select, insert, update, delete on table public.customers, public.measurements, public.orders, public.payments to authenticated;
grant select, insert on table public.chethipani_logs to authenticated;
grant select on public.dashboard_orders, public.chethipani_summary, public.delivery_calendar_load to authenticated;

notify pgrst, 'reload schema';
