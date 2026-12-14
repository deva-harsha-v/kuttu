"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  CalendarOrderSummary,
  DeliveryCalendarLoadRow,
  OrderStatus,
} from "@/lib/supabase/types";
import {
  listQueuedOrders,
  queuedOrderToDashboardOrders,
} from "@/lib/offlineQueue";
import { getGarmentLabel } from "@/config/garmentTemplates";
import { useI18n } from "@/lib/i18n/I18nProvider";

interface DeliveryCalendarModalProps {
  open: boolean;
  onClose: () => void;
  selectedDate?: string;
  onSelectDate?: (dateStr: string) => void;
}

function getTodayIstString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function parseIsoYearMonth(isoDate: string): { year: number; month: number } {
  const [y, m] = isoDate.split("-").map(Number);
  if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
    return { year: y, month: m - 1 };
  }
  const today = getTodayIstString().split("-").map(Number);
  return { year: today[0], month: today[1] - 1 };
}

function toIsoDate(year: number, monthZeroIdx: number, day: number): string {
  return [
    year,
    String(monthZeroIdx + 1).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
}

function formatMonthTitle(
  year: number,
  monthZeroIdx: number,
  lang: "en" | "te"
): string {
  const dt = new Date(Date.UTC(year, monthZeroIdx, 1));
  return dt.toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatDateLong(isoDate: string, lang: "en" | "te"): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(lang === "te" ? "te-IN" : "en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_TE = ["ఆది", "సోమ", "మంగళ", "బుధ", "గురు", "శుక్ర", "శని"];

function stageBadgeClass(status: OrderStatus): string {
  switch (status) {
    case "ready":
      return "bg-[#DCFCE7] text-[#15803D]";
    case "stitching":
      return "bg-[#DBEAFE] text-[#1D4ED8]";
    case "cutting":
      return "bg-[#FEF3C7] text-[#B45309]";
    default:
      return "bg-[#F3EDE0] text-[#6B1D2F]";
  }
}

export function DeliveryCalendarModal({
  open,
  onClose,
  selectedDate,
  onSelectDate,
}: DeliveryCalendarModalProps) {
  const { lang, t } = useI18n();
  const supabase = useMemo(() => createClient(), []);
  const todayStr = useMemo(() => getTodayIstString(), []);

  const initialAnchor = selectedDate || todayStr;
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(
    () => parseIsoYearMonth(initialAnchor)
  );
  const [activeDate, setActiveDate] = useState<string>(initialAnchor);
  const [offlinePendingOrders, setOfflinePendingOrders] = useState<
    Array<{
      delivery_date: string;
      client_request_id: string;
      summary: CalendarOrderSummary;
    }>
  >([]);

  useEffect(() => {
    if (!open) return;
    let mounted = true;
    void listQueuedOrders().then((records) => {
      if (!mounted) return;
      const items = records.flatMap(queuedOrderToDashboardOrders);
      setOfflinePendingOrders(
        items.map((o) => ({
          delivery_date: o.delivery_date,
          client_request_id: o.client_request_id,
          summary: {
            id: o.id,
            order_number: 0,
            customer_name: o.customer_name,
            garment_type: o.garment_type,
            target_group: o.target_group,
            order_kind: o.order_kind,
            quantity: o.quantity,
            status: o.status,
            is_pending_sync: true,
          },
        }))
      );
    });
    return () => {
      mounted = false;
    };
  }, [open]);

  const {
    data: loadRows = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<DeliveryCalendarLoadRow[]>({
    queryKey: ["delivery_calendar_load"],
    enabled: open,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("delivery_calendar_load")
        .select("*")
        .order("delivery_date", { ascending: true });
      if (error) throw error;
      return (data || []) as DeliveryCalendarLoadRow[];
    },
  });

  // Merge Supabase view with any unsynced offline orders
  const loadByDate = useMemo(() => {
    const map = new Map<string, DeliveryCalendarLoadRow>();
    for (const row of loadRows) {
      map.set(row.delivery_date, {
        delivery_date: row.delivery_date,
        order_count: Number(row.order_count || 0),
        total_quantity: Number(row.total_quantity || 0),
        orders: Array.isArray(row.orders) ? row.orders : [],
      });
    }

    for (const off of offlinePendingOrders) {
      const existing = map.get(off.delivery_date);
      if (existing) {
        map.set(off.delivery_date, {
          ...existing,
          order_count: existing.order_count + 1,
          total_quantity: existing.total_quantity + off.summary.quantity,
          orders: [off.summary, ...existing.orders],
        });
      } else {
        map.set(off.delivery_date, {
          delivery_date: off.delivery_date,
          order_count: 1,
          total_quantity: off.summary.quantity,
          orders: [off.summary],
        });
      }
    }
    return map;
  }, [loadRows, offlinePendingOrders]);

  if (!open) return null;

  const firstDayWeekday = new Date(
    Date.UTC(viewMonth.year, viewMonth.month, 1)
  ).getUTCDay();
  const daysInMonth = new Date(
    Date.UTC(viewMonth.year, viewMonth.month + 1, 0)
  ).getUTCDate();

  const cells: Array<{ day: number | null; iso: string | null }> = [];
  for (let i = 0; i < firstDayWeekday; i++) {
    cells.push({ day: null, iso: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, iso: toIsoDate(viewMonth.year, viewMonth.month, d) });
  }

  const goPrevMonth = () => {
    setViewMonth((curr) =>
      curr.month === 0
        ? { year: curr.year - 1, month: 11 }
        : { year: curr.year, month: curr.month - 1 }
    );
  };

  const goNextMonth = () => {
    setViewMonth((curr) =>
      curr.month === 11
        ? { year: curr.year + 1, month: 0 }
        : { year: curr.year, month: curr.month + 1 }
    );
  };

  const goToday = () => {
    setViewMonth(parseIsoYearMonth(todayStr));
    setActiveDate(todayStr);
  };

  const activeDayLoad = loadByDate.get(activeDate);
  const activeOrders = activeDayLoad?.orders ?? [];
  const activeOrderCount = activeDayLoad?.order_count ?? 0;
  const activeTotalQty = activeDayLoad?.total_quantity ?? 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 overflow-y-auto register-paper"
    >
      <div className="tape-rule" />
      <div className="mx-auto max-w-xl px-4 pt-4 pb-28 space-y-4">
        {/* Header */}
        <header className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#6B1D2F] text-[#EAB308]">
              <CalendarDays className="h-6 w-6" />
            </span>
            <div>
              <h2 className="text-xl font-black text-[#6B1D2F]">
                {t.calendar.title}
              </h2>
              <p className="text-xs font-semibold text-[#1E1B4B]/65">
                {t.calendar.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-2xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B]"
          >
            <X className="h-6 w-6" />
          </button>
        </header>

        {/* Month Navigation + Today Shortcut */}
        <div className="register-card flex items-center justify-between gap-2 rounded-2xl p-2">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label={t.calendar.prevMonth}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl bg-[#FAF7F0] text-[#1E1B4B] active:bg-[#EAB308]/30"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <div className="text-center">
            <div className="text-base font-black text-[#1E1B4B]">
              {formatMonthTitle(viewMonth.year, viewMonth.month, lang)}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goToday}
              className="min-h-[48px] rounded-xl border border-[#E7E0D2] bg-[#FAF7F0] px-3 text-xs font-extrabold text-[#6B1D2F] active:bg-[#EAB308]/30"
            >
              {t.calendar.today}
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label={t.calendar.nextMonth}
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl bg-[#FAF7F0] text-[#1E1B4B] active:bg-[#EAB308]/30"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Workload Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E7E0D2] bg-white px-3 py-2 text-[11px] font-extrabold">
          <span className="inline-flex items-center gap-1.5 text-[#1E1B4B]/80">
            <span className="h-3 w-3 rounded-sm border border-[#E7E0D2] bg-[#FAF7F0]" />
            {t.calendar.legendFree}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#1D4ED8]">
            <span className="h-3 w-3 rounded-sm border border-[#2563EB]/40 bg-[#DBEAFE]" />
            {t.calendar.legendModerate}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#DC2626]">
            <span className="h-3 w-3 rounded-sm border border-[#DC2626]/40 bg-[#FEE2E2]" />
            {t.calendar.legendBusy}
          </span>
        </div>

        {/* Calendar Grid */}
        {isError ? (
          <div className="rounded-3xl border-2 border-[#DC2626]/30 bg-[#FEE2E2]/40 p-6 text-center space-y-3">
            <p className="text-sm font-bold text-[#DC2626]">
              {t.calendar.loadError}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-[#6B1D2F] px-4 text-sm font-extrabold text-[#FAF7F0]"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{t.calendar.retry}</span>
            </button>
          </div>
        ) : (
          <div className="rounded-3xl border-2 border-[#E7E0D2] bg-white p-2.5 shadow-xs">
            {/* Weekday Headers */}
            <div className="grid grid-cols-7 gap-1 pb-2 text-center">
              {(lang === "te" ? WEEKDAYS_TE : WEEKDAYS_EN).map((dayLabel) => (
                <div
                  key={dayLabel}
                  className="text-[11px] font-black uppercase text-[#1E1B4B]/55"
                >
                  {dayLabel}
                </div>
              ))}
            </div>

            {isLoading ? (
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 35 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-16 rounded-xl skeleton-shimmer"
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-1">
                {cells.map((cell, idx) => {
                  if (!cell.day || !cell.iso) {
                    return <div key={`empty-${idx}`} className="h-16" />;
                  }

                  const iso = cell.iso;
                  const load = loadByDate.get(iso);
                  const orderCount = load?.order_count ?? 0;
                  const totalQty = load?.total_quantity ?? 0;
                  const isSelected = activeDate === iso;
                  const isToday = todayStr === iso;

                  const toneClass =
                    orderCount === 0
                      ? "bg-[#FAF7F0] border-[#E7E0D2] text-[#1E1B4B]"
                      : orderCount <= 2
                      ? "bg-[#DBEAFE]/65 border-[#2563EB]/40 text-[#1E40AF]"
                      : "bg-[#FEE2E2]/80 border-[#DC2626]/45 text-[#B91C1C]";

                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setActiveDate(iso)}
                      className={`h-16 flex flex-col items-center justify-between rounded-xl border-2 p-1 text-center transition active:scale-95 ${toneClass} ${
                        isSelected
                          ? "ring-2 ring-[#6B1D2F] ring-offset-1 border-[#6B1D2F]!"
                          : isToday
                          ? "border-[#EAB308]!"
                          : ""
                      }`}
                    >
                      <span
                        className={`text-xs font-black tabular-nums leading-none ${
                          isToday
                            ? "rounded-md bg-[#EAB308] px-1.5 py-0.5 text-[#1E1B4B]"
                            : ""
                        }`}
                      >
                        {cell.day}
                      </span>

                      {orderCount === 0 ? (
                        <span className="text-[9px] font-bold text-[#1E1B4B]/55 leading-tight truncate max-w-full">
                          {t.calendar.freeLabel}
                        </span>
                      ) : (
                        <div className="leading-tight">
                          <div className="text-[10px] font-black tabular-nums">
                            {orderCount}{" "}
                            {orderCount === 1
                              ? t.calendar.orderSingular
                              : t.calendar.orderPlural}
                          </div>
                          <div className="text-[9px] font-bold opacity-85 tabular-nums">
                            {totalQty} {t.calendar.pcsShort}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Day Drill-Down Sheet */}
        <section className="rounded-3xl border-2 border-[#E7E0D2] bg-white p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E0D2] pb-2.5">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-[#6B1D2F]">
                {t.calendar.ordersOnDate}
              </span>
              <h3 className="text-lg font-black text-[#1E1B4B]">
                {formatDateLong(activeDate, lang)}
              </h3>
            </div>

            <span
              className={`rounded-xl px-3 py-1.5 text-xs font-black tabular-nums ${
                activeOrderCount === 0
                  ? "bg-[#FAF7F0] text-[#1E1B4B]/70 border border-[#E7E0D2]"
                  : activeOrderCount <= 2
                  ? "bg-[#DBEAFE] text-[#1D4ED8]"
                  : "bg-[#FEE2E2] text-[#DC2626]"
              }`}
            >
              {activeOrderCount === 0
                ? t.calendar.freeLabel
                : `${activeOrderCount} ${
                    activeOrderCount === 1
                      ? t.calendar.orderSingular
                      : t.calendar.orderPlural
                  } / ${activeTotalQty} ${t.calendar.pcsShort}`}
            </span>
          </div>

          {activeOrderCount >= 3 && (
            <div className="flex items-center gap-2 rounded-xl bg-[#FEE2E2] px-3 py-2 text-xs font-extrabold text-[#B91C1C]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{t.calendar.busyWarning}</span>
            </div>
          )}

          {activeOrders.length === 0 ? (
            <p className="py-4 text-center text-sm font-bold text-[#1E1B4B]/60">
              {t.calendar.noOrdersOnDate}
            </p>
          ) : (
            <div className="space-y-2">
              {activeOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[#E7E0D2] bg-[#FAF7F0] p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-[#6B1D2F] px-2 py-0.5 text-xs font-black text-[#FAF7F0] tabular-nums">
                        {ord.is_pending_sync
                          ? t.today.pendingSync
                          : `#${ord.order_number}`}
                      </span>
                      <span className="truncate text-sm font-extrabold text-[#1E1B4B]">
                        {ord.customer_name}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-bold text-[#1E1B4B]/75">
                      {getGarmentLabel(ord.garment_type, lang)} •{" "}
                      {t.today.qty}:{" "}
                      <span className="tabular-nums">{ord.quantity}</span>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-extrabold ${stageBadgeClass(
                      ord.status
                    )}`}
                  >
                    {t.status[ord.status]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Select This Date CTA (Only when opened from New Order Wizard) */}
      {onSelectDate && (
        <div className="fixed bottom-0 inset-x-0 z-50 border-t-2 border-[#E7E0D2] bg-[#FAF7F0]/95 backdrop-blur-md px-4 py-3 pb-safe">
          <div className="mx-auto max-w-xl">
            <button
              type="button"
              onClick={() => onSelectDate(activeDate)}
              className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] px-4 text-base font-black text-[#1E1B4B] shadow-sm active:scale-95 transition"
            >
              <Check className="h-5 w-5 stroke-[2.5]" />
              <span>
                {t.calendar.selectThisDate} ({formatDateLong(activeDate, lang)})
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
