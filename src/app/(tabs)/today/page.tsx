"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  HandCoins,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  WifiOff,
} from "lucide-react";
import { OrderCardSkeleton } from "@/components/Skeletons";
import { EmptyState } from "@/components/EmptyState";
import { DeliveryCalendarModal } from "@/components/DeliveryCalendarModal";
import { usePoornaSummary } from "@/lib/hooks/usePoornaTracker";
import { createClient, formatSupabaseError } from "@/lib/supabase/client";
import type {
  ChethipaniSummary,
  DashboardOrder,
  OrderStatus,
} from "@/lib/supabase/types";
import {
  listQueuedOrders,
  queuedOrderToDashboardOrders,
} from "@/lib/offlineQueue";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useOnlineStatus } from "@/lib/useOnlineStatus";
import { OrderCard } from "@/components/OrderCard";

type QueueTab = "overdue" | "today" | "upcoming" | "ready";

interface UndoToastState {
  orderId: string;
  orderNumber: number;
  prevStatus: OrderStatus;
  nextStatus: OrderStatus;
}

export default function TodayPage() {
  const { lang, setLang, t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);

  const [activeTab, setActiveTab] = useState<QueueTab>("today");
  const [offlineOrders, setOfflineOrders] = useState<DashboardOrder[]>([]);
  const isOnline = useOnlineStatus();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [stageError, setStageError] = useState<string | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: poornaSummary } = usePoornaSummary();

  const { data: chethipaniSummary } = useQuery<ChethipaniSummary>({
    queryKey: ["chethipani_summary"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chethipani_summary")
        .select("*")
        .maybeSingle();
      if (error) throw error;
      return (
        data ?? {
          today_sent_blouses: 0,
          today_sent_amount: 0,
          outstanding_blouses: 0,
          outstanding_amount: 0,
        }
      );
    },
  });

  const loadOffline = useCallback(async () => {
    const items = await listQueuedOrders();
    const mapped = items.flatMap(queuedOrderToDashboardOrders);
    setOfflineOrders((prev) => {
      prev.forEach((o) =>
        o.local_preview_urls?.forEach((u) => URL.revokeObjectURL(u))
      );
      return mapped;
    });
  }, []);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      void loadOffline();
    });
    const onQueueUpdate = () => void loadOffline();
    window.addEventListener("kuttu:queue-updated", onQueueUpdate);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("kuttu:queue-updated", onQueueUpdate);
    };
  }, [loadOffline]);

  const {
    data: cloudOrders = [],
    isLoading,
    isError: ordersIsError,
    error: ordersError,
    refetch: refetchOrders,
  } = useQuery<DashboardOrder[]>({
    queryKey: ["dashboard_orders"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dashboard_orders")
        .select("*")
        .order("delivery_date", { ascending: true })
        .order("order_number", { ascending: true });
      if (error) throw error;
      return (data || []) as DashboardOrder[];
    },
  });

  const allOrders = useMemo(() => {
    const cloudRequestIds = new Set(
      cloudOrders.map((o) => o.client_request_id)
    );
    const pendingOnly = offlineOrders.filter(
      (o) => !cloudRequestIds.has(o.client_request_id)
    );
    return [...pendingOnly, ...cloudOrders];
  }, [cloudOrders, offlineOrders]);

  const grouped = useMemo(() => {
    const buckets: Record<QueueTab, DashboardOrder[]> = {
      overdue: [],
      today: [],
      upcoming: [],
      ready: [],
    };
    for (const order of allOrders) {
      if (order.bucket === "overdue") buckets.overdue.push(order);
      else if (order.bucket === "today") buckets.today.push(order);
      else if (order.bucket === "upcoming") buckets.upcoming.push(order);
      else if (order.bucket === "ready") buckets.ready.push(order);
    }
    return buckets;
  }, [allOrders]);

  const stageMutation = useMutation({
    mutationFn: async ({
      orderId,
      nextStatus,
    }: {
      orderId: string;
      nextStatus: OrderStatus;
    }) => {
      const { error } = await supabase
        .from("orders")
        .update({ status: nextStatus })
        .eq("id", orderId);
      if (error) throw error;
    },
    onMutate: async ({ orderId, nextStatus }) => {
      await queryClient.cancelQueries({ queryKey: ["dashboard_orders"] });
      const previous = queryClient.getQueryData<DashboardOrder[]>([
        "dashboard_orders",
      ]);

      queryClient.setQueryData<DashboardOrder[]>(
        ["dashboard_orders"],
        (old = []) =>
          old.map((o) => {
            if (o.id !== orderId) return o;
            const nextBucket =
              nextStatus === "ready" ? "ready" : o.bucket === "ready" ? "today" : o.bucket;
            return { ...o, status: nextStatus, bucket: nextBucket };
          })
      );

      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["dashboard_orders"], context.previous);
      }
      setStageError(formatSupabaseError(err, t.common.error));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard_orders"] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({
        queryKey: ["delivery_calendar_load"],
      });
    },
  });

  const handleAdvanceStage = (
    order: DashboardOrder,
    nextStatus: OrderStatus
  ) => {
    setStageError(null);
    const prevStatus = order.status;
    stageMutation.mutate({ orderId: order.id, nextStatus });

    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoToast({
      orderId: order.id,
      orderNumber: order.order_number,
      prevStatus,
      nextStatus,
    });
    undoTimerRef.current = setTimeout(() => {
      setUndoToast(null);
    }, 5000);
  };

  const handleUndo = () => {
    if (!undoToast) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    stageMutation.mutate({
      orderId: undoToast.orderId,
      nextStatus: undoToast.prevStatus,
    });
    setUndoToast(null);
  };

  const tabConfigs: {
    key: QueueTab;
    label: string;
    activeClass: string;
    badgeClass: string;
  }[] = [
    {
      key: "overdue",
      label: t.today.overdue,
      activeClass: "border-[#DC2626] bg-[#FEE2E2] text-[#DC2626]",
      badgeClass: "bg-[#DC2626] text-white",
    },
    {
      key: "today",
      label: t.today.dueToday,
      activeClass: "border-[#D97706] bg-[#FEF3C7] text-[#B45309]",
      badgeClass: "bg-[#D97706] text-white",
    },
    {
      key: "upcoming",
      label: t.today.upcoming,
      activeClass: "border-[#2563EB] bg-[#DBEAFE] text-[#1D4ED8]",
      badgeClass: "bg-[#2563EB] text-white",
    },
    {
      key: "ready",
      label: t.today.ready,
      activeClass: "border-[#16A34A] bg-[#DCFCE7] text-[#15803D]",
      badgeClass: "bg-[#16A34A] text-white",
    },
  ];

  const activeList = grouped[activeTab];

  const renderEmptyState = () => {
    if (activeTab === "overdue") {
      return (
        <EmptyState
          lang={lang}
          icon={<AlertCircle className="h-7 w-7 text-[#16A34A]" />}
          titleEn="No overdue orders!"
          titleTe="గడువు దాటిన ఆర్డర్లు లేవు"
          subtitleEn="All stitching work is right on schedule."
          subtitleTe="అన్ని ఆర్డర్లు సమయానికి నడుస్తున్నాయి."
        />
      );
    }
    if (activeTab === "today") {
      return (
        <EmptyState
          lang={lang}
          icon={<CheckCircle2 className="h-7 w-7 text-[#D97706]" />}
          titleEn="No deliveries due today"
          titleTe="ఈరోజు డెలివరీలు లేవు"
          subtitleEn="Tap below to record a new garment order."
          subtitleTe="కొత్త ఆర్డర్ నమోదు చేయడానికి కింద నొక్కండి."
          actionLabel={t.nav.newOrder}
          actionIcon={<Plus className="h-5 w-5" />}
          actionHref="/order/new"
        />
      );
    }
    if (activeTab === "upcoming") {
      return (
        <EmptyState
          lang={lang}
          icon={<CalendarClock className="h-7 w-7 text-[#2563EB]" />}
          titleEn="No upcoming deliveries in the next 7 days"
          titleTe="వచ్చే 7 రోజుల్లో డెలివరీలు లేవు"
          actionLabel={t.nav.newOrder}
          actionIcon={<Plus className="h-5 w-5" />}
          actionHref="/order/new"
        />
      );
    }
    return (
      <EmptyState
        lang={lang}
        icon={<PackageCheck className="h-7 w-7 text-[#16A34A]" />}
        titleEn="No orders waiting for pickup"
        titleTe="పికప్ కోసం సిద్ధంగా ఉన్న ఆర్డర్లు లేవు"
        subtitleEn="Advance stitching orders to Ready to notify customers on WhatsApp."
        subtitleTe="ఆర్డర్లు సిద్ధం దశకు వచ్చాక కస్టమర్లకు WhatsApp చేయండి."
      />
    );
  };

  return (
    <div className="px-4 pt-4 pb-6 space-y-4">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
        <div className="border-l-4 border-[#6B1D2F] pl-2.5">
          <h1 className="text-2xl font-black tracking-tight text-[#6B1D2F] leading-tight">
            {t.today.title}
          </h1>
          <p className="text-xs font-semibold text-[#1E1B4B]/65">
            {t.appName} • {t.appSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isOnline && (
            <span className="inline-flex items-center gap-1 rounded-xl bg-[#FEF3C7] border border-[#D97706]/30 px-2.5 py-1.5 text-xs font-bold text-[#D97706]">
              <WifiOff className="h-4 w-4" />
              {t.settings.offline}
            </span>
          )}
          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "te" : "en")}
            className="min-h-[44px] rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] px-3 text-xs font-extrabold text-[#6B1D2F] shadow-2xs active:bg-[#F3EDE0]"
          >
            {lang === "en" ? "తెలుగు" : "EN"}
          </button>
        </div>
      </header>

      {/* Quick-Access Register Strip: Chethipani, Poorna & Delivery Calendar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Link
          href="/chethipani"
          className="register-card min-h-[60px] flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 active:bg-[#FAF7F0] transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6B1D2F] text-[#EAB308]">
              <HandCoins className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-black text-[#6B1D2F]">
                {t.chethipani.cardTitle}
              </div>
              <div className="truncate text-[11px] font-semibold text-[#1E1B4B]/65">
                {t.chethipani.cardSubtitle}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {chethipaniSummary &&
              (chethipaniSummary.outstanding_blouses > 0 ||
                chethipaniSummary.outstanding_amount > 0) && (
                <span className="rounded-lg bg-[#FEF3C7] px-2 py-1 text-[11px] font-black text-[#B45309] tabular-nums">
                  {chethipaniSummary.outstanding_blouses} · ₹
                  {Number(chethipaniSummary.outstanding_amount).toLocaleString(
                    "en-IN"
                  )}
                </span>
              )}
            <ChevronRight className="h-4 w-4 text-[#6B1D2F]/60" />
          </div>
        </Link>

        <Link
          href="/poorna"
          className="register-card min-h-[60px] flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 active:bg-[#FAF7F0] transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E1B4B] text-[#EAB308]">
              <Scissors className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-black text-[#6B1D2F]">
                {t.poorna.cardTitle}
              </div>
              <div className="truncate text-[11px] font-semibold text-[#1E1B4B]/65">
                {t.poorna.cardSubtitle}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {poornaSummary && poornaSummary.grand_total_count > 0 && (
              <span className="rounded-lg bg-[#6B1D2F]/10 px-2 py-1 text-[11px] font-black text-[#6B1D2F] tabular-nums">
                {poornaSummary.total_lining_count}L · {poornaSummary.total_sadha_count}S
              </span>
            )}
            <ChevronRight className="h-4 w-4 text-[#6B1D2F]/60" />
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setCalendarOpen(true)}
          className="register-card sm:col-span-2 min-h-[60px] flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left active:bg-[#FAF7F0] transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAB308] text-[#1E1B4B] border border-[#CA8A04]/40">
              <CalendarDays className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-black text-[#1E1B4B]">
                {t.calendar.quickButton}
              </div>
              <div className="truncate text-[11px] font-semibold text-[#1E1B4B]/65">
                {t.calendar.title}
              </div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#1E1B4B]/45" />
        </button>
      </div>

      {/* 4 Priority Queue Tabs */}
      <div className="grid grid-cols-2 gap-2">
        {tabConfigs.map((tab) => {
          const isSelected = activeTab === tab.key;
          const count = grouped[tab.key].length;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`min-h-[56px] flex items-center justify-between rounded-2xl px-3.5 py-2 font-extrabold transition active:scale-95 ${
                isSelected
                  ? `border-2 ${tab.activeClass}`
                  : "border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B]/80"
              }`}
            >
              <span className="text-sm leading-tight text-left">
                {tab.label}
              </span>
              <span
                className={`ml-2 inline-flex min-w-[28px] h-7 items-center justify-center rounded-full px-2 text-xs font-black tabular-nums ${
                  isSelected
                    ? tab.badgeClass
                    : "bg-[#F3EDE0] text-[#1E1B4B]"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Stage mutation / query error */}
      {stageError && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#DC2626]/40 bg-[#FEE2E2] p-3 text-xs font-bold text-[#B91C1C]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{stageError}</span>
        </div>
      )}

      {/* Queue List */}
      {isLoading ? (
        <OrderCardSkeleton count={3} />
      ) : ordersIsError && allOrders.length === 0 ? (
        <div className="rounded-2xl border border-[#DC2626]/40 bg-[#FEE2E2] p-4 space-y-2.5 text-xs font-bold text-[#B91C1C]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{formatSupabaseError(ordersError, t.common.error)}</span>
          </div>
          <button
            type="button"
            onClick={() => void refetchOrders()}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#6B1D2F] px-3.5 text-xs font-extrabold text-[#FAF7F0]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t.calendar.retry}</span>
          </button>
        </div>
      ) : activeList.length === 0 ? (
        renderEmptyState()
      ) : (
        <div className="space-y-3">
          {activeList.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              onAdvanceStage={handleAdvanceStage}
              onOpenDetail={(o) => {
                if (!o.is_pending_sync) {
                  router.push(`/orders?id=${o.id}`);
                }
              }}
            />
          ))}
        </div>
      )}

      {/* 5-second Undo Toast */}
      {undoToast && (
        <div className="fixed bottom-24 inset-x-4 z-50 mx-auto max-w-md">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#1E1B4B] px-4 py-3 text-[#FAF7F0] shadow-xl">
            <div className="text-sm font-bold">
              <span className="tabular-nums text-[#EAB308]">
                #{undoToast.orderNumber}
              </span>{" "}
              {t.today.movedTo} {t.status[undoToast.nextStatus]}
            </div>
            <button
              type="button"
              onClick={handleUndo}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#EAB308] px-3.5 text-sm font-extrabold text-[#1E1B4B] active:scale-95"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t.today.undo}</span>
            </button>
          </div>
        </div>
      )}

      <DeliveryCalendarModal
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
      />
    </div>
  );
}
