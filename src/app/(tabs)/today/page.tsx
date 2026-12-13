"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  PackageCheck,
  Plus,
  RotateCcw,
  WifiOff,
} from "lucide-react";
import { OrderCardSkeleton } from "@/components/Skeletons";
import { EmptyState } from "@/components/EmptyState";
import { createClient } from "@/lib/supabase/client";
import type { DashboardOrder, OrderStatus } from "@/lib/supabase/types";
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
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const { data: cloudOrders = [], isLoading } = useQuery<DashboardOrder[]>({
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
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["dashboard_orders"], context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard_orders"] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });

  const handleAdvanceStage = (
    order: DashboardOrder,
    nextStatus: OrderStatus
  ) => {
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
      <header className="flex items-center justify-between gap-2 border-b-2 border-[#E7E0D2] pb-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[#6B1D2F]">
            {t.today.title}
          </h1>
          <p className="text-xs font-semibold text-[#1E1B4B]/65">
            {t.appName} • {t.appSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isOnline && (
            <span className="inline-flex items-center gap-1 rounded-xl bg-[#FEF3C7] px-2.5 py-1.5 text-xs font-bold text-[#D97706]">
              <WifiOff className="h-4 w-4" />
              {t.settings.offline}
            </span>
          )}
          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "te" : "en")}
            className="min-h-[44px] rounded-xl border-2 border-[#E7E0D2] bg-white px-3 text-xs font-extrabold text-[#6B1D2F]"
          >
            {lang === "en" ? "తెలుగు" : "EN"}
          </button>
        </div>
      </header>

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
              className={`min-h-[56px] flex items-center justify-between rounded-2xl border-2 px-3.5 py-2 font-extrabold transition active:scale-95 ${
                isSelected
                  ? tab.activeClass
                  : "border-[#E7E0D2] bg-white text-[#1E1B4B]/80"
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

      {/* Queue List */}
      {isLoading ? (
        <OrderCardSkeleton count={3} />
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
    </div>
  );
}
