import { expect, test, type Page } from "@playwright/test";

function getIstDatePlusDays(days: number): string {
  const nowIst = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  nowIst.setDate(nowIst.getDate() + days);
  return [
    nowIst.getFullYear(),
    String(nowIst.getMonth() + 1).padStart(2, "0"),
    String(nowIst.getDate()).padStart(2, "0"),
  ].join("-");
}

interface MockOrderRow {
  id: string;
  shop_id: string;
  order_number: number;
  client_request_id: string;
  order_group_id: string | null;
  customer_id: string;
  measurement_id: string | null;
  specs_snapshot: Record<string, string | number>;
  garment_type: string;
  order_kind: "new_cloth" | "alteration";
  target_group: "women" | "men" | "kids";
  quantity: number;
  unit_price: number;
  photo_public_ids: string[];
  categorized_photos: {
    cloth: string[];
    design: string[];
    measurement_ref: string[];
  };
  design_notes: string | null;
  lining_included: boolean;
  start_date: string;
  delivery_date: string;
  status: "pending" | "cutting" | "stitching" | "ready" | "delivered";
  total_amount: number;
  ready_at: string | null;
  delivered_at: string | null;
  archived: boolean;
  created_at: string;
}

interface MockChethipaniRow {
  id: string;
  shop_id: string;
  entry_type: "sent" | "settled";
  blouse_count: number;
  rate_per_blouse: number;
  amount: number;
  worker_name: string | null;
  note: string | null;
  recorded_at: string;
}

interface MockPoornaRow {
  id: string;
  shop_id: string;
  worker_name: string;
  entry_type: "given" | "settled";
  lining_count: number;
  sadha_count: number;
  note: string | null;
  recorded_at: string;
}

async function setupStatefulSupabaseMock(page: Page) {
  const todayStr = getIstDatePlusDays(0);
  const busyDate = getIstDatePlusDays(1);
  const shopId = "shop-e2e-1";

  const customers = [
    {
      id: "cust-1",
      shop_id: shopId,
      name: "Lakshmi",
      phone: "+919876500001",
      notes: null,
      preferred_language: "en",
      avatar_public_id: null,
      archived: false,
      created_at: new Date().toISOString(),
    },
  ];

  const payments: Array<{
    id: string;
    shop_id: string;
    order_id: string;
    amount: number;
    type: "advance" | "balance";
    note: string | null;
    paid_at: string;
  }> = [];

  let nextOrderNumber = 104;

  // Seed 3 active orders on busyDate so calendar highlights 3+ busy date
  const orders: MockOrderRow[] = [101, 102, 103].map((num, idx) => ({
    id: `ord-seed-${num}`,
    shop_id: shopId,
    order_number: num,
    client_request_id: `req-seed-${num}`,
    order_group_id: null,
    customer_id: "cust-1",
    measurement_id: null,
    specs_snapshot: { shoulder: "14" },
    garment_type: "blouse",
    order_kind: "new_cloth",
    target_group: "women",
    quantity: idx === 0 ? 2 : 1,
    unit_price: 500,
    photo_public_ids: [],
    categorized_photos: { cloth: [], design: [], measurement_ref: [] },
    design_notes: null,
    lining_included: false,
    start_date: todayStr,
    delivery_date: busyDate,
    status: "stitching",
    total_amount: idx === 0 ? 1000 : 500,
    ready_at: null,
    delivered_at: null,
    archived: false,
    created_at: new Date().toISOString(),
  }));

  const chethipaniLogs: MockChethipaniRow[] = [];
  const poornaLogs: MockPoornaRow[] = [];

  function computeDashboardRows() {
    return orders
      .filter((o) => o.status !== "delivered" && !o.archived)
      .map((o) => {
        const cust = customers.find((c) => c.id === o.customer_id) ?? customers[0];
        const totalPaid = payments
          .filter((p) => p.order_id === o.id)
          .reduce((s, p) => s + p.amount, 0);
        const bucket =
          o.status === "ready"
            ? "ready"
            : o.delivery_date < todayStr
            ? "overdue"
            : o.delivery_date === todayStr
            ? "today"
            : "upcoming";
        return {
          ...o,
          customer_name: cust.name,
          customer_phone: cust.phone,
          customer_language: cust.preferred_language,
          customer_avatar: cust.avatar_public_id,
          total_paid: totalPaid,
          balance_due: Math.max(0, o.total_amount - totalPaid),
          bucket,
        };
      });
  }

  function computeCalendarRows() {
    const byDate = new Map<string, MockOrderRow[]>();
    for (const o of orders) {
      if (o.status === "delivered" || o.archived) continue;
      const list = byDate.get(o.delivery_date) ?? [];
      list.push(o);
      byDate.set(o.delivery_date, list);
    }
    return Array.from(byDate.entries()).map(([delivery_date, list]) => ({
      delivery_date,
      order_count: list.length,
      total_quantity: list.reduce((s, o) => s + o.quantity, 0),
      orders: list.map((o) => {
        const cust = customers.find((c) => c.id === o.customer_id) ?? customers[0];
        return {
          id: o.id,
          order_number: o.order_number,
          customer_name: cust.name,
          garment_type: o.garment_type,
          target_group: o.target_group,
          order_kind: o.order_kind,
          quantity: o.quantity,
          status: o.status,
        };
      }),
    }));
  }

  function computeChethipaniSummary() {
    const todaySent = chethipaniLogs
      .filter((l) => l.entry_type === "sent")
      .reduce((s, l) => s + l.blouse_count, 0);
    const todayAmt = chethipaniLogs
      .filter((l) => l.entry_type === "sent")
      .reduce((s, l) => s + l.amount, 0);
    const outBlouses = chethipaniLogs.reduce((s, l) => s + l.blouse_count, 0);
    const outAmount = chethipaniLogs.reduce((s, l) => s + l.amount, 0);
    return {
      today_sent_blouses: todaySent,
      today_sent_amount: todayAmt,
      outstanding_blouses: outBlouses,
      outstanding_amount: outAmount,
    };
  }

  function computePoornaSummary() {
    const todayLining = poornaLogs
      .filter((l) => l.entry_type === "given")
      .reduce((s, l) => s + l.lining_count, 0);
    const todaySadha = poornaLogs
      .filter((l) => l.entry_type === "given")
      .reduce((s, l) => s + l.sadha_count, 0);
    const totalLining = poornaLogs.reduce((s, l) => s + l.lining_count, 0);
    const totalSadha = poornaLogs.reduce((s, l) => s + l.sadha_count, 0);
    return {
      today_lining_count: todayLining,
      today_sadha_count: todaySadha,
      today_total_count: todayLining + todaySadha,
      total_lining_count: totalLining,
      total_sadha_count: totalSadha,
      grand_total_count: totalLining + totalSadha,
    };
  }

  await page.route("https://placeholder.supabase.co/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method();
    const accept = req.headers()["accept"] || "";
    const wantsSingle = accept.includes("application/vnd.pgrst.object+json");

    if (pathname.startsWith("/auth/v1/")) {
      const userObj = {
        id: "user-e2e-1",
        email: "tailor@kuttu.test",
        role: "authenticated",
      };
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          pathname.includes("/user")
            ? { user: userObj }
            : { session: { access_token: "tok", user: userObj }, user: userObj }
        ),
      });
    }

    if (pathname === "/rest/v1/profiles") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          wantsSingle ? { shop_id: shopId } : [{ shop_id: shopId }]
        ),
      });
    }

    if (pathname === "/rest/v1/shops") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          wantsSingle
            ? { id: shopId, name: "Kuttu Boutique", next_order_number: nextOrderNumber }
            : [{ id: shopId, name: "Kuttu Boutique", next_order_number: nextOrderNumber }]
        ),
      });
    }

    if (pathname === "/rest/v1/customers") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(customers),
      });
    }

    if (pathname === "/rest/v1/measurements") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    }

    if (pathname === "/rest/v1/dashboard_orders") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(computeDashboardRows()),
      });
    }

    if (pathname === "/rest/v1/delivery_calendar_load") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(computeCalendarRows()),
      });
    }

    if (pathname === "/rest/v1/orders") {
      if (method === "PATCH") {
        const idFilter = url.searchParams.get("id") || "";
        const targetId = idFilter.replace(/^eq\./, "");
        const body = req.postDataJSON() as Partial<MockOrderRow>;
        const target = orders.find((o) => o.id === targetId);
        if (target && body.status) {
          target.status = body.status;
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(target ? [target] : []),
        });
      }

      const joined = orders.map((o) => {
        const cust = customers.find((c) => c.id === o.customer_id) ?? customers[0];
        const ordPayments = payments.filter((p) => p.order_id === o.id);
        return {
          ...o,
          customers: {
            name: cust.name,
            phone: cust.phone,
            preferred_language: cust.preferred_language,
            avatar_public_id: cust.avatar_public_id,
          },
          payments: ordPayments,
        };
      });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(joined),
      });
    }

    if (pathname === "/rest/v1/rpc/create_multi_order") {
      const payload = req.postDataJSON() as {
        p_order_group_id: string;
        p_customer_id: string | null;
        p_customer_name: string;
        p_customer_phone: string;
        p_customer_language: "te" | "en";
        p_start_date: string | null;
        p_delivery_date: string;
        p_advance: number;
        p_items: Array<{
          client_request_id: string;
          order_kind: "new_cloth" | "alteration";
          target_group: "women" | "men" | "kids";
          garment_type: string;
          specs: Record<string, string | number>;
          quantity: number;
          unit_price: number;
          design_notes: string | null;
          lining_included: boolean;
        }>;
      };

      let cust = customers.find((c) => c.phone === payload.p_customer_phone);
      if (!cust) {
        cust = {
          id: `cust-${customers.length + 1}`,
          shop_id: shopId,
          name: payload.p_customer_name,
          phone: payload.p_customer_phone,
          notes: null,
          preferred_language: payload.p_customer_language || "en",
          avatar_public_id: null,
          archived: false,
          created_at: new Date().toISOString(),
        };
        customers.unshift(cust);
      }

      let remainingAdv = Number(payload.p_advance || 0);
      const created: MockOrderRow[] = [];
      for (const item of payload.p_items) {
        const total = item.unit_price * item.quantity;
        const newOrd: MockOrderRow = {
          id: `ord-${nextOrderNumber}`,
          shop_id: shopId,
          order_number: nextOrderNumber++,
          client_request_id: item.client_request_id,
          order_group_id: payload.p_order_group_id,
          customer_id: cust.id,
          measurement_id: null,
          specs_snapshot: item.specs || {},
          garment_type: item.garment_type,
          order_kind: item.order_kind,
          target_group: item.target_group,
          quantity: item.quantity,
          unit_price: item.unit_price,
          photo_public_ids: [],
          categorized_photos: { cloth: [], design: [], measurement_ref: [] },
          design_notes: item.design_notes,
          lining_included: item.lining_included,
          start_date: payload.p_start_date || todayStr,
          delivery_date: payload.p_delivery_date,
          status: "pending",
          total_amount: total,
          ready_at: null,
          delivered_at: null,
          archived: false,
          created_at: new Date().toISOString(),
        };
        orders.unshift(newOrd);
        created.push(newOrd);

        if (remainingAdv > 0 && total > 0) {
          const adv = Math.min(remainingAdv, total);
          remainingAdv -= adv;
          payments.push({
            id: `pay-${payments.length + 1}`,
            shop_id: shopId,
            order_id: newOrd.id,
            amount: adv,
            type: "advance",
            note: null,
            paid_at: new Date().toISOString(),
          });
        }
      }

      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(created),
      });
    }

    if (pathname === "/rest/v1/rpc/mark_delivered") {
      const payload = req.postDataJSON() as {
        p_order_id: string;
        p_amount_collected: number;
      };
      const ord = orders.find((o) => o.id === payload.p_order_id);
      if (ord) {
        if (payload.p_amount_collected > 0) {
          payments.push({
            id: `pay-${payments.length + 1}`,
            shop_id: shopId,
            order_id: ord.id,
            amount: payload.p_amount_collected,
            type: "balance",
            note: null,
            paid_at: new Date().toISOString(),
          });
        }
        ord.status = "delivered";
        ord.delivered_at = new Date().toISOString();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(ord || null),
      });
    }

    if (pathname === "/rest/v1/chethipani_summary") {
      const sum = computeChethipaniSummary();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(wantsSingle ? sum : [sum]),
      });
    }

    if (pathname === "/rest/v1/chethipani_logs") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(chethipaniLogs),
      });
    }

    if (pathname === "/rest/v1/rpc/send_chethipani") {
      const payload = req.postDataJSON() as {
        p_blouse_count: number;
        p_rate_per_blouse: number;
        p_worker_name: string | null;
        p_note: string | null;
      };
      const row: MockChethipaniRow = {
        id: `che-${chethipaniLogs.length + 1}`,
        shop_id: shopId,
        entry_type: "sent",
        blouse_count: payload.p_blouse_count,
        rate_per_blouse: payload.p_rate_per_blouse,
        amount: payload.p_blouse_count * payload.p_rate_per_blouse,
        worker_name: payload.p_worker_name,
        note: payload.p_note,
        recorded_at: new Date().toISOString(),
      };
      chethipaniLogs.unshift(row);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(row),
      });
    }

    if (pathname === "/rest/v1/rpc/settle_chethipani") {
      const payload = req.postDataJSON() as {
        p_mode: "full_reset" | "by_blouses" | "by_amount";
        p_blouse_count: number;
        p_amount: number;
        p_rate_per_blouse: number;
        p_worker_name: string | null;
        p_note: string | null;
      };
      const sum = computeChethipaniSummary();
      let deltaB = 0;
      let deltaA = 0;
      if (payload.p_mode === "full_reset") {
        deltaB = -sum.outstanding_blouses;
        deltaA = -sum.outstanding_amount;
      } else if (payload.p_mode === "by_blouses") {
        deltaB = -payload.p_blouse_count;
        deltaA = -(payload.p_blouse_count * payload.p_rate_per_blouse);
      } else {
        deltaB = 0;
        deltaA = -payload.p_amount;
      }
      const row: MockChethipaniRow = {
        id: `che-${chethipaniLogs.length + 1}`,
        shop_id: shopId,
        entry_type: "settled",
        blouse_count: deltaB,
        rate_per_blouse: payload.p_rate_per_blouse,
        amount: deltaA,
        worker_name: payload.p_worker_name,
        note: payload.p_note,
        recorded_at: new Date().toISOString(),
      };
      chethipaniLogs.unshift(row);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(row),
      });
    }

    if (pathname === "/rest/v1/poorna_stitching_summary") {
      const sum = computePoornaSummary();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(wantsSingle ? sum : [sum]),
      });
    }

    if (pathname === "/rest/v1/poorna_stitching_logs") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(poornaLogs),
      });
    }

    if (pathname === "/rest/v1/rpc/give_poorna_blouses") {
      const payload = req.postDataJSON() as {
        p_lining_count: number;
        p_sadha_count: number;
        p_note: string | null;
        p_worker_name?: string;
      };
      if (
        payload.p_lining_count < 0 ||
        payload.p_sadha_count < 0 ||
        (payload.p_lining_count === 0 && payload.p_sadha_count === 0)
      ) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ message: "Invalid blouse counts" }),
        });
      }
      const row: MockPoornaRow = {
        id: `prn-${poornaLogs.length + 1}`,
        shop_id: shopId,
        worker_name: payload.p_worker_name || "Poorna",
        entry_type: "given",
        lining_count: payload.p_lining_count,
        sadha_count: payload.p_sadha_count,
        note: payload.p_note,
        recorded_at: new Date().toISOString(),
      };
      poornaLogs.unshift(row);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entry: row, summary: computePoornaSummary() }),
      });
    }

    if (pathname === "/rest/v1/rpc/settle_poorna_counts") {
      const payload = req.postDataJSON() as {
        p_lining_count: number;
        p_sadha_count: number;
        p_note: string | null;
      };
      const curr = computePoornaSummary();
      if (
        payload.p_lining_count > curr.total_lining_count ||
        payload.p_sadha_count > curr.total_sadha_count
      ) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ message: "Deduction exceeds outstanding" }),
        });
      }
      const row: MockPoornaRow = {
        id: `prn-${poornaLogs.length + 1}`,
        shop_id: shopId,
        worker_name: "Poorna",
        entry_type: "settled",
        lining_count: -payload.p_lining_count,
        sadha_count: -payload.p_sadha_count,
        note: payload.p_note,
        recorded_at: new Date().toISOString(),
      };
      poornaLogs.unshift(row);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entry: row, summary: computePoornaSummary() }),
      });
    }

    if (pathname === "/rest/v1/rpc/reset_poorna_counts") {
      const payload = req.postDataJSON() as { p_note: string | null };
      const curr = computePoornaSummary();
      const row: MockPoornaRow = {
        id: `prn-${poornaLogs.length + 1}`,
        shop_id: shopId,
        worker_name: "Poorna",
        entry_type: "settled",
        lining_count: -curr.total_lining_count,
        sadha_count: -curr.total_sadha_count,
        note: payload.p_note,
        recorded_at: new Date().toISOString(),
      };
      poornaLogs.unshift(row);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entry: row, summary: computePoornaSummary() }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
}

test.describe("Kuttu Mobile Shop-Floor E2E (390x844)", () => {
  test("executes bilingual switch, delivery calendar, 3-step wizard, stage advance+undo, cloth tag, delivery, and Chethipani", async ({
    page,
  }) => {
    await setupStatefulSupabaseMock(page);
    const todayStr = getIstDatePlusDays(0);
    const busyDate = getIstDatePlusDays(1);
    const busyDayNum = String(Number(busyDate.split("-")[2]));
    const todayDayNum = String(Number(todayStr.split("-")[2]));

    // 1. Today Register & Language Toggle
    await page.goto("/today");
    await expect(page.getByText("Today's Register")).toBeVisible();

    await page.getByRole("button", { name: "తెలుగు" }).click();
    await expect(page.getByText("ఈరోజు రిజిస్టర్")).toBeVisible();
    await expect(page.getByText("గడువు దాటినవి")).toBeVisible();
    await expect(page.getByRole("link", { name: "కస్టమర్లు" })).toBeVisible();

    await page.getByRole("button", { name: "EN" }).click();
    await expect(page.getByText("Today's Register")).toBeVisible();

    // 2. Open Delivery Calendar Checker from Today & inspect busy date
    await page.getByRole("button", { name: /Check Delivery Dates/i }).click();
    await expect(
      page.getByRole("heading", { name: "Delivery Calendar" })
    ).toBeVisible();
    await expect(page.getByText("3 Orders").first()).toBeVisible();

    // Click busy date cell (contains "3 Orders")
    await page
      .locator("button", { hasText: "3 Orders" })
      .first()
      .click();
    await expect(page.getByText("Heavy workload on this date")).toBeVisible();
    await expect(page.getByText("#101")).toBeVisible();
    // Selection action should NOT appear when opened from Today
    await expect(
      page.getByRole("button", { name: /Select This Date/i })
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Close" }).click();

    // 3. Complete 3-Step New Order Wizard
    await page.getByRole("link", { name: "New Order", exact: true }).click();
    await expect(page).toHaveURL(/\/order\/new/);

    // Step 1: New customer Padma (English selected so receipt preview is predictable)
    await page.getByPlaceholder("Name", { exact: true }).fill("Padma");
    await page.getByPlaceholder("9876543210").fill("9876543210");
    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("button", { name: "Next" }).click();

    // Step 2: Blouse + Measurements + Qty 2 + Notes + Unit Price ₹1000
    await page.getByRole("button", { name: /Measurements/i }).click();
    const chestInput = page.getByLabel("Chest Loose");
    await chestInput.click();
    await chestInput.fill("36");
    await page.getByRole("button", { name: "½" }).click();
    await expect(chestInput).toHaveValue("36.5");

    await page.getByRole("button", { name: "Increase quantity" }).click();
    await page
      .getByPlaceholder(/Notes \(neck style/i)
      .fill("Boat neck piping");
    await page.getByPlaceholder(/Amount per item/i).fill("1000");
    await page.getByRole("button", { name: "Next" }).click();

    // Step 3: Schedule + Delivery Calendar Selection + Advance ₹500 + Done
    await expect(page.getByText("2 × ₹1,000 = ₹2,000")).toBeVisible();
    await page.getByPlaceholder("0").fill("500");
    await expect(page.getByText("₹1,500")).toBeVisible();

    await page.getByRole("button", { name: /Check Availability/i }).click();
    // Select Today date inside calendar so order lands in Due Today tab
    await page
      .locator("button", { hasText: new RegExp(`^${todayDayNum}(?:Free|\\d)`) })
      .first()
      .click();
    await page.getByRole("button", { name: /Select This Date/i }).click();
    // Form state preserved
    await expect(page.getByText("2 × ₹1,000 = ₹2,000")).toBeVisible();

    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText("Order Created!")).toBeVisible();
    await expect(page.getByText(/Notify Padma via WhatsApp/i)).toBeVisible();
    await expect(page.locator("textarea")).toContainText("2×₹1,000 = ₹2,000");
    await page.getByRole("button", { name: "Skip" }).click();

    // 4. Today Stage Advancement + Undo Toast + Cloth Tag + Delivered Balance
    await expect(page).toHaveURL(/\/today/);
    await expect(page.getByText("Padma")).toBeVisible();
    await expect(page.getByText("#104")).toBeVisible();

    // Advance Pending -> Cutting, then Undo
    await page.getByRole("button", { name: /Advance: Cutting/i }).click();
    await expect(page.getByText(/Moved to Cutting/i)).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: /Advance: Cutting/i })).toBeVisible();

    // Advance Cutting -> Stitching -> Ready
    await page.getByRole("button", { name: /Advance: Cutting/i }).click();
    await page.getByRole("button", { name: /Advance: Stitching/i }).click();
    await page.getByRole("button", { name: /Advance: Ready/i }).click();

    // Open Ready tab and inspect Cloth Tag + Mark Delivered
    await page.getByRole("button", { name: /^Ready/i }).click();
    await expect(page.getByText("Padma")).toBeVisible();
    await expect(page.getByRole("link", { name: "WhatsApp" })).toBeVisible();

    await page.getByText("Padma").click();
    await expect(page).toHaveURL(/\/orders\?id=ord-104/);

    await page.getByRole("button", { name: /Cloth Tag #Slip/i }).click();
    await expect(page.getByText("SLIP NUMBER")).toBeVisible();
    await expect(page.getByText("#104").last()).toBeVisible();
    await page.getByRole("button", { name: "Close" }).last().click();

    await page.getByRole("button", { name: /Mark Delivered/i }).click();
    await expect(page.getByText(/₹1,?500 balance collected\?/i)).toBeVisible();
    await page
      .getByRole("button", { name: /Yes \(Full Balance\) \(₹1,?500\)/i })
      .click();
    await expect(page.getByText("Delivered").first()).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();

    // 5. Chethipani Send +4 @ ₹20 (= ₹80) and Settle 2 Blouses (= ₹40 remaining)
    await page.getByRole("link", { name: /Today/i }).click();
    await page.getByRole("link", { name: /చేతిపని లెక్క|Chethipani/i }).click();
    await expect(page).toHaveURL(/\/chethipani/);

    await page.getByRole("button", { name: "+3" }).click(); // 1 + 3 = 4
    await expect(page.getByText("Total: ₹80")).toBeVisible();
    await page.getByRole("button", { name: /Send Blouses/i }).click();

    await expect(page.getByText("4 Blouses · ₹80").first()).toBeVisible();
    await expect(page.getByText("+4 Blouses")).toBeVisible();

    await page.getByRole("button", { name: /Pay \/ Settle Worker/i }).click();
    await page.getByRole("button", { name: /Settle by Blouse Count/i }).click();
    await page.getByPlaceholder("0").fill("2");
    await page.getByRole("button", { name: /Confirm Settlement/i }).click();

    await expect(
      page.getByText("2 Blouses · ₹40", { exact: true })
    ).toBeVisible();
    await expect(page.getByText("+4 Blouses")).toBeVisible();
    await expect(page.getByText("-2 Blouses")).toBeVisible();

    // Silence unused variable warning if busyDayNum wasn't directly needed
    expect(Number(busyDayNum)).toBeGreaterThan(0);
  });

  test("executes Poorna count-only tracker Scenarios 1-6 + Today/Settings integration (390x844)", async ({
    page,
  }) => {
    await setupStatefulSupabaseMock(page);

    await page.goto("/today");
    await page.getByRole("link", { name: /పూర్ణ కుట్టు లెక్క/i }).click();
    await expect(page).toHaveURL(/\/poorna/);

    // Verify bilingual toggle works cleanly on /poorna & zero rupee symbols appear
    await expect(page.getByText("Poorna Stitching Tracker")).toBeVisible();
    await page.getByRole("button", { name: "తెలుగు" }).click();
    await expect(page.getByText("పూర్ణ కుట్టు లెక్క").first()).toBeVisible();
    await page.getByRole("button", { name: "EN" }).click();
    await expect(page.getByText("Poorna Stitching Tracker")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("₹");

    // Scenario 1: Initial State all 0
    await expect(page.getByText("Day Total: 0")).toBeVisible();

    const liningInput = page.getByLabel("Lining Blouse");
    const sadhaInput = page.getByLabel("Sadha Blouse");

    // Scenario 2: Give Lining = 3, Sadha = 0
    await liningInput.fill("3");
    await page.getByRole("button", { name: /Give to Poorna/i }).click();
    await expect(page.getByText("Day Total: 3")).toBeVisible();

    // Scenario 3: Give Lining = 0, Sadha = 5 -> Today = 8
    await sadhaInput.fill("5");
    await page.getByRole("button", { name: /Give to Poorna/i }).click();
    await expect(page.getByText("Day Total: 8")).toBeVisible();

    // Scenario 4: Give Both Lining = 2, Sadha = 3 + Note -> Day Total = 13, Grand Total = 13
    await liningInput.fill("2");
    await sadhaInput.fill("3");
    await page.getByLabel("Note (optional)").fill("Red bundle");
    await page.getByRole("button", { name: /Give to Poorna/i }).click();
    await expect(page.getByText("Day Total: 13")).toBeVisible();
    await expect(page.getByText("13 Blouses")).toBeVisible();
    await expect(page.getByText("Red bundle")).toBeVisible();

    // Scenario 5: Minus Specific Counts (Lining -2, Sadha -3 -> 8 remaining, Today stays 13)
    await page.getByRole("button", { name: /Reset \/ Minus Count/i }).click();
    await page.getByLabel("Minus Lining Count").fill("2");
    await page.getByLabel("Minus Sadha Count").fill("3");
    await page.getByRole("button", { name: /Confirm Settlement/i }).click();
    await expect(page.getByText("8 Blouses")).toBeVisible();
    await expect(page.getByText("Day Total: 13")).toBeVisible();

    // Scenario 6: Reset All to Zero (confirmation step -> 0 remaining, history intact)
    await page.getByRole("button", { name: /Reset \/ Minus Count/i }).click();
    await page.getByRole("button", { name: /Reset All to Zero/i }).click();
    await page.getByRole("button", { name: /Confirm Settlement/i }).click();
    await page.getByRole("button", { name: /Confirm Reset to 0/i }).click();
    await expect(page.getByText("0 Blouses")).toBeVisible();
    await expect(page.getByText("Red bundle")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("₹");

    // Scenario 10: Verify Settings -> Workers link navigates to /poorna
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("link", { name: /Poorna Stitching Tracker/i }).click();
    await expect(page).toHaveURL(/\/poorna/);
  });
});
