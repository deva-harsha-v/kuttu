import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";

const migrationsDir = path.resolve(__dirname, "../supabase/migrations");
const sql0001 = fs.readFileSync(
  path.join(migrationsDir, "0001_init.sql"),
  "utf8"
);
const sql0002 = fs.readFileSync(
  path.join(migrationsDir, "0002_multi_garment_and_templates.sql"),
  "utf8"
);
const sql0003 = fs.readFileSync(
  path.join(migrationsDir, "0003_chethipani_and_calendar.sql"),
  "utf8"
);
const sql0004 = fs.readFileSync(
  path.join(migrationsDir, "0004_chethipani_permissions_fix.sql"),
  "utf8"
);
const sql0005 = fs.readFileSync(
  path.join(migrationsDir, "0005_ensure_shop_profile.sql"),
  "utf8"
);
const sql0007 = fs.readFileSync(
  path.join(migrationsDir, "0007_poorna_stitching_tracker.sql"),
  "utf8"
);

describe("SQL Migration Static Integrity & Security Audit (0001–0005)", () => {
  it("enables RLS and enforces shop_id = current_shop_id() across all tenant tables", () => {
    const rlsTables = [
      "shops",
      "profiles",
      "customers",
      "measurements",
      "measurement_versions",
      "orders",
      "payments",
    ];
    for (const tbl of rlsTables) {
      expect(sql0001).toContain(`alter table ${tbl} enable row level security;`);
    }

    expect(sql0003).toContain("alter table chethipani_logs enable row level security;");
    expect(sql0003).toContain("for select to authenticated");
    expect(sql0003).toContain("for insert to authenticated");
    expect(sql0003).toContain("using (shop_id = current_shop_id())");
    expect(sql0003).toContain("with check (shop_id = current_shop_id())");
    // Append-only ledger: no UPDATE or DELETE policy on chethipani_logs
    expect(sql0003).not.toMatch(/create policy .* on chethipani_logs\s+for (update|delete|all)/i);
  });

  it("enforces idempotent client_request_id and per-shop sequential slip numbers in create_order", () => {
    expect(sql0001).toContain("next_order_number int not null default 101");
    expect(sql0002).toContain("where shop_id = v_shop and client_request_id = p_client_request_id");
    expect(sql0002).toContain("update shops set next_order_number = next_order_number + 1");
    expect(sql0002).toContain("returning next_order_number - 1 into v_number");
  });

  it("preserves immutable specs_snapshot and archives measurement edits into measurement_versions", () => {
    expect(sql0001).toContain("create trigger measurements_versioning");
    expect(sql0001).toContain("insert into measurement_versions (shop_id, measurement_id, specs, fit_notes)");
    expect(sql0001).toContain("specs_snapshot jsonb not null default '{}'::jsonb");
  });

  it("manages status timestamps and mark_delivered balance validation idempotently", () => {
    expect(sql0001).toContain("create trigger orders_status_times");
    expect(sql0001).toContain("if new.status = 'ready' and new.ready_at is null then");
    expect(sql0001).toContain("if new.status in ('pending', 'cutting', 'stitching') then");
    expect(sql0001).toContain("new.ready_at := null;");
    expect(sql0001).toContain("if v_order.status = 'delivered' then return v_order; end if;");
    expect(sql0001).toContain("if coalesce(p_amount_collected, 0) > v_balance then");
    expect(sql0001).toContain("raise exception 'Collected amount exceeds balance due';");
  });

  it("implements IST Asia/Kolkata bucketing in dashboard_orders with security_invoker = true", () => {
    expect(sql0002).toContain("create view dashboard_orders with (security_invoker = true) as");
    expect(sql0002).toContain("now() at time zone 'Asia/Kolkata'");
    expect(sql0002).toContain("when o.status = 'ready' then 'ready'");
    expect(sql0002).toContain("when o.delivery_date < t.d then 'overdue'");
    expect(sql0002).toContain("when o.delivery_date = t.d then 'today'");
    expect(sql0002).toContain("when o.delivery_date <= t.d + 7 then 'upcoming'");
  });

  it("enforces transactional locking and negative-balance protection in Chethipani RPCs", () => {
    expect(sql0003).toContain("create view chethipani_summary with (security_invoker = true) as");
    expect(sql0003).toContain("perform 1 from shops where id = v_shop for update;");
    expect(sql0003).toContain("p_mode = 'full_reset'");
    expect(sql0003).toContain("p_mode = 'by_blouses'");
    expect(sql0003).toContain("p_mode = 'by_amount'");
    expect(sql0003).toContain("Settlement exceeds outstanding blouse count");
    expect(sql0003).toContain("Settlement amount exceeds outstanding balance");
    expect(sql0003).toContain("v_delta_blouses := 0;");
  });

  it("defines delivery_calendar_load with security_invoker excluding delivered and archived orders", () => {
    expect(sql0003).toContain("create view delivery_calendar_load with (security_invoker = true) as");
    expect(sql0003).toContain("where o.status <> 'delivered'");
    expect(sql0003).toContain("and not o.archived");
    expect(sql0003).toContain("group by o.delivery_date;");
    expect(sql0004).toContain("grant select on public.delivery_calendar_load to authenticated;");
    expect(sql0005).toContain("create or replace function ensure_shop_profile() returns uuid");
  });

  it("defines count-only append-only Poorna ledger, RLS, IST summary view, and locking RPCs", () => {
    expect(sql0007).toContain("create table if not exists public.poorna_stitching_logs");
    expect(sql0007).toContain("entry_type text not null check (entry_type in ('given', 'settled'))");
    expect(sql0007).toContain("constraint poorna_valid_entry check");
    expect(sql0007).toContain("create index if not exists poorna_logs_shop_date_idx");
    expect(sql0007).toContain("alter table public.poorna_stitching_logs enable row level security;");
    expect(sql0007).toContain("using (shop_id = current_shop_id())");
    expect(sql0007).toContain("with check (shop_id = current_shop_id())");
    expect(sql0007).toContain("revoke update, delete on table public.poorna_stitching_logs from authenticated;");
    expect(sql0007).toContain("create trigger poorna_logs_immutable");
    expect(sql0007).toContain("create view public.poorna_stitching_summary with (security_invoker = true) as");
    expect(sql0007).toContain("now() at time zone 'Asia/Kolkata'");
    expect(sql0007).toContain("create or replace function public.give_poorna_blouses(");
    expect(sql0007).toContain("create or replace function public.settle_poorna_counts(");
    expect(sql0007).toContain("create or replace function public.reset_poorna_counts(");
    expect(sql0007).toContain("perform 1 from public.shops where id = v_shop for update;");
    // Strictly count-only: no rupee/amount/price columns
    expect(sql0007).not.toMatch(/\b(amount|price|rate_per_blouse|rupee)\b/i);
  });
});

const liveSupabaseUrl = process.env.LOCAL_SUPABASE_URL;
const liveAnonKey = process.env.LOCAL_SUPABASE_ANON_KEY;
const liveServiceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY;
const hasLiveSupabase = Boolean(
  liveSupabaseUrl && liveAnonKey && liveServiceKey
);

describe.skipIf(!hasLiveSupabase)(
  "Live Local Supabase Database & RLS Integration Tests",
  () => {
    it("verifies multi-tenant RLS, RPC idempotency, Chethipani ledger, and delivery_calendar_load", async () => {
      const admin = createClient(liveSupabaseUrl!, liveServiceKey!);
      const ts = Date.now();
      const emailA = `shop-a-${ts}@kuttu.test`;
      const emailB = `shop-b-${ts}@kuttu.test`;
      const password = "TestPassword123!";

      const { data: uA } = await admin.auth.admin.createUser({
        email: emailA,
        password,
        email_confirm: true,
        user_metadata: { shop_name: "Shop A" },
      });
      const { data: uB } = await admin.auth.admin.createUser({
        email: emailB,
        password,
        email_confirm: true,
        user_metadata: { shop_name: "Shop B" },
      });

      const clientA = createClient(liveSupabaseUrl!, liveAnonKey!);
      const clientB = createClient(liveSupabaseUrl!, liveAnonKey!);
      await clientA.auth.signInWithPassword({ email: emailA, password });
      await clientB.auth.signInWithPassword({ email: emailB, password });

      const reqId = crypto.randomUUID();
      const istToday = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
      }).format(new Date());

      const { data: ord1, error: e1 } = await clientA.rpc("create_order", {
        p_client_request_id: reqId,
        p_customer_id: null,
        p_customer_name: "Lakshmi",
        p_customer_phone: "+919876543210",
        p_garment_type: "blouse",
        p_specs: { chest_loose: "36" },
        p_fit_notes: "Original note",
        p_save_measurements: true,
        p_quantity: 2,
        p_design_notes: null,
        p_photo_public_ids: [],
        p_lining_included: false,
        p_delivery_date: istToday,
        p_total_amount: 1000,
        p_advance: 200,
      });
      expect(e1).toBeNull();
      expect(ord1.order_number).toBe(101);

      // Idempotent retry returns same slip without incrementing order_number
      const { data: ord1Retry } = await clientA.rpc("create_order", {
        p_client_request_id: reqId,
        p_customer_id: null,
        p_customer_name: "Lakshmi",
        p_customer_phone: "+919876543210",
        p_garment_type: "blouse",
        p_specs: { chest_loose: "36" },
        p_fit_notes: "Original note",
        p_save_measurements: true,
        p_quantity: 2,
        p_design_notes: null,
        p_photo_public_ids: [],
        p_lining_included: false,
        p_delivery_date: istToday,
        p_total_amount: 1000,
        p_advance: 200,
      });
      expect(ord1Retry.id).toBe(ord1.id);
      expect(ord1Retry.order_number).toBe(101);

      // User B sees 0 orders from User A & gets independent slip #101
      const { data: bVisibleOrders } = await clientB.from("orders").select("*");
      expect(bVisibleOrders).toEqual([]);

      const { data: ordB } = await clientB.rpc("create_order", {
        p_client_request_id: crypto.randomUUID(),
        p_customer_id: null,
        p_customer_name: "Sita",
        p_customer_phone: "+919876543219",
        p_garment_type: "kurta",
        p_specs: { length: "42" },
        p_fit_notes: null,
        p_save_measurements: true,
        p_quantity: 1,
        p_design_notes: null,
        p_photo_public_ids: [],
        p_lining_included: false,
        p_delivery_date: istToday,
        p_total_amount: 800,
        p_advance: 0,
      });
      expect(ordB.order_number).toBe(101);

      // Chethipani send +5, settle -2, amount-only -15, full reset
      await clientA.rpc("send_chethipani", {
        p_blouse_count: 5,
        p_rate_per_blouse: 15,
        p_worker_name: "Raju",
        p_note: null,
      });
      await clientA.rpc("settle_chethipani", {
        p_mode: "by_blouses",
        p_blouse_count: 2,
        p_amount: 0,
        p_rate_per_blouse: 15,
        p_worker_name: null,
        p_note: null,
      });
      await clientA.rpc("settle_chethipani", {
        p_mode: "by_amount",
        p_blouse_count: 0,
        p_amount: 15,
        p_rate_per_blouse: 15,
        p_worker_name: null,
        p_note: null,
      });
      const { data: sumMid } = await clientA
        .from("chethipani_summary")
        .select("*")
        .single();
      expect(sumMid.outstanding_blouses).toBe(3);
      expect(Number(sumMid.outstanding_amount)).toBe(30);

      await clientA.rpc("settle_chethipani", {
        p_mode: "full_reset",
        p_blouse_count: 0,
        p_amount: 0,
        p_rate_per_blouse: 15,
        p_worker_name: null,
        p_note: null,
      });
      const { data: sumEnd } = await clientA
        .from("chethipani_summary")
        .select("*")
        .single();
      expect(sumEnd.outstanding_blouses).toBe(0);
      expect(Number(sumEnd.outstanding_amount)).toBe(0);

      // Delivery calendar load reflects Shop A's active order
      const { data: calRows } = await clientA
        .from("delivery_calendar_load")
        .select("*")
        .eq("delivery_date", istToday);
      expect(calRows?.[0]?.order_count).toBe(1);
      expect(calRows?.[0]?.total_quantity).toBe(2);

      // Poorna count-only tracker Scenarios 1-9
      const { data: poorna0 } = await clientA
        .from("poorna_stitching_summary")
        .select("*")
        .single();
      expect(poorna0.grand_total_count).toBe(0);

      await clientA.rpc("give_poorna_blouses", { p_lining_count: 3, p_sadha_count: 0 });
      await clientA.rpc("give_poorna_blouses", { p_lining_count: 0, p_sadha_count: 5 });
      await clientA.rpc("give_poorna_blouses", { p_lining_count: 2, p_sadha_count: 3, p_note: "Batch" });
      const { data: poornaAfterGiven } = await clientA
        .from("poorna_stitching_summary")
        .select("*")
        .single();
      expect(poornaAfterGiven.today_lining_count).toBe(5);
      expect(poornaAfterGiven.today_sadha_count).toBe(8);
      expect(poornaAfterGiven.today_total_count).toBe(13);
      expect(poornaAfterGiven.grand_total_count).toBe(13);

      // Tenant isolation: Shop B sees 0 Poorna rows
      const { data: bPoorna } = await clientB.from("poorna_stitching_logs").select("*");
      expect(bPoorna).toEqual([]);

      // Oversized deduction rejected
      const { error: badSettle } = await clientA.rpc("settle_poorna_counts", {
        p_lining_count: 99,
        p_sadha_count: 0,
      });
      expect(badSettle).not.toBeNull();

      await clientA.rpc("settle_poorna_counts", { p_lining_count: 2, p_sadha_count: 3 });
      const { data: poornaMid } = await clientA
        .from("poorna_stitching_summary")
        .select("*")
        .single();
      expect(poornaMid.total_lining_count).toBe(3);
      expect(poornaMid.total_sadha_count).toBe(5);
      expect(poornaMid.grand_total_count).toBe(8);

      await clientA.rpc("reset_poorna_counts", { p_note: "Done" });
      const { data: poornaReset } = await clientA
        .from("poorna_stitching_summary")
        .select("*")
        .single();
      expect(poornaReset.total_lining_count).toBe(0);
      expect(poornaReset.total_sadha_count).toBe(0);
      expect(poornaReset.grand_total_count).toBe(0);

      if (uA.user) await admin.auth.admin.deleteUser(uA.user.id);
      if (uB.user) await admin.auth.admin.deleteUser(uB.user.id);
    });
  }
);
