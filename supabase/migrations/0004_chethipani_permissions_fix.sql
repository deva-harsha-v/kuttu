-- 0004_chethipani_permissions_fix.sql
-- Idempotent grant & RLS verification for Chethipani and Delivery Calendar.

grant usage on schema public to authenticated;
grant select, insert on table public.chethipani_logs to authenticated;
grant select on public.chethipani_summary to authenticated;
grant select on public.delivery_calendar_load to authenticated;

alter table public.chethipani_logs enable row level security;

drop policy if exists tenant_select on public.chethipani_logs;
create policy tenant_select on public.chethipani_logs
  for select to authenticated
  using (shop_id = current_shop_id());

drop policy if exists tenant_insert on public.chethipani_logs;
create policy tenant_insert on public.chethipani_logs
  for insert to authenticated
  with check (shop_id = current_shop_id());

notify pgrst, 'reload schema';
