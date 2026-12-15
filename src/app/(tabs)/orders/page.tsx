"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Phone,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Tag,
  X,
} from "lucide-react";
import { OrderCardSkeleton } from "@/components/Skeletons";
import { EmptyState } from "@/components/EmptyState";
import { createClient, formatSupabaseError } from "@/lib/supabase/client";
import type {
  CustomerLanguage,
  Order,
  OrderStatus,
  OrderWithDetails,
  Payment,
  PhotoCategory,
} from "@/lib/supabase/types";
import {
  getGarmentLabel,
  getMeasurementLabel,
} from "@/config/garmentTemplates";
import {
  getCloudinaryFullUrl,
  getCloudinaryThumbnailUrl,
} from "@/lib/cloudinary";
import { formatIndianPhoneDisplay } from "@/lib/phone";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { StatusStepper } from "@/components/StatusStepper";
import { ClothTagModal } from "@/components/ClothTagModal";
import { DeliveredSheet } from "@/components/DeliveredSheet";
import { WhatsAppButton } from "@/components/WhatsAppButton";

type StatusFilter = "all" | "active" | "delivered";

interface JoinedOrderRow extends Order {
  customers: {
    name: string;
    phone: string;
    preferred_language?: CustomerLanguage;
    avatar_public_id?: string | null;
  } | null;
  payments: Payment[] | null;
}

function OrdersContent() {
  const { lang, t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);

  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [manualOrderId, setManualOrderId] = useState<string | null>(null);
  const [dismissedParamId, setDismissedParamId] = useState<string | null>(null);
  const [showClothTag, setShowClothTag] = useState(false);
  const [showDeliveredSheet, setShowDeliveredSheet] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const paramOrderId = searchParams.get("id");
  const selectedOrderId =
    manualOrderId ??
    (paramOrderId && paramOrderId !== dismissedParamId ? paramOrderId : null);

  const {
    data: orders = [],
    isLoading,
    isError: ordersIsError,
    error: ordersError,
    refetch: refetchOrders,
  } = useQuery<OrderWithDetails[]>({
    queryKey: ["orders"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select(
          "*, customers(name, phone, preferred_language, avatar_public_id), payments(id, shop_id, order_id, amount, type, note, paid_at)"
        )
        .eq("archived", false)
        .order("created_at", { ascending: false })
        .limit(200);

      if (error) throw error;
      const rows = (data || []) as unknown as JoinedOrderRow[];
      return rows.map((row) => {
        const payments = row.payments || [];
        const totalPaid = payments.reduce(
          (sum, p) => sum + Number(p.amount || 0),
          0
        );
        const totalAmount = Number(row.total_amount || 0);
        return {
          ...row,
          customer_name: row.customers?.name || "Customer",
          customer_phone: row.customers?.phone || "",
          customer_language: row.customers?.preferred_language || "te",
          customer_avatar: row.customers?.avatar_public_id ?? null,
          payments,
          total_paid: totalPaid,
          balance_due: Math.max(0, totalAmount - totalPaid),
        };
      });
    },
  });

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === "active" && o.status === "delivered") return false;
      if (filter === "delivered" && o.status !== "delivered") return false;
      if (!q) return true;
      const numMatch = String(o.order_number).includes(q.replace(/^#/, ""));
      const nameMatch = o.customer_name.toLowerCase().includes(q);
      const phoneMatch = o.customer_phone.replace(/\D/g, "").includes(q);
      return numMatch || nameMatch || phoneMatch;
    });
  }, [orders, filter, search]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  const statusMutation = useMutation({
    mutationFn: async ({
      orderId,
      status,
    }: {
      orderId: string;
      status: OrderStatus;
    }) => {
      const { error } = await supabase
        .from("orders")
        .update({ status })
        .eq("id", orderId);
      if (error) throw error;
    },
    onMutate: () => {
      setDetailError(null);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard_orders"] });
    },
    onError: (err) => {
      setDetailError(formatSupabaseError(err, t.common.error));
    },
  });

  const deliverMutation = useMutation({
    mutationFn: async ({
      orderId,
      amountCollected,
    }: {
      orderId: string;
      amountCollected: number;
    }) => {
      const { error } = await supabase.rpc("mark_delivered", {
        p_order_id: orderId,
        p_amount_collected: amountCollected,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setShowDeliveredSheet(false);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard_orders"] });
    },
  });

  const closeDetail = () => {
    setManualOrderId(null);
    if (paramOrderId) {
      setDismissedParamId(paramOrderId);
      router.replace("/orders");
    }
  };

  const photoCategories: PhotoCategory[] = [
    "cloth",
    "design",
    "measurement_ref",
  ];

  return (
    <div className="px-4 pt-4 pb-6 space-y-4">
      <header className="border-b border-[#E2D9C8] pb-3">
        <h1 className="border-l-4 border-[#6B1D2F] pl-2.5 text-2xl font-black tracking-tight text-[#6B1D2F]">
          {t.orders.title}
        </h1>
      </header>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-[#1E1B4B]/45" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.orders.searchPlaceholder}
          className="min-h-[56px] w-full rounded-2xl border border-[#E2D9C8] bg-[#FFFDF9] pl-11 pr-10 text-base font-bold text-[#1E1B4B] shadow-2xs focus:border-2 focus:border-[#6B1D2F] focus:outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#1E1B4B]/50"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Filter Segmented Bar */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#E2D9C8] bg-[#F3EDE0]/75 p-1">
        {(["all", "active", "delivered"] as StatusFilter[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`min-h-[48px] rounded-xl px-3 text-sm font-extrabold transition ${
              filter === key
                ? "bg-[#6B1D2F] text-[#FAF7F0] shadow-xs"
                : "text-[#1E1B4B]/75 hover:bg-white/50"
            }`}
          >
            {t.orders[key]}
          </button>
        ))}
      </div>

      {/* Orders List */}
      {isLoading ? (
        <OrderCardSkeleton count={4} />
      ) : ordersIsError ? (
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
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          lang={lang}
          icon={<ClipboardList className="h-7 w-7 text-[#6B1D2F]" />}
          titleEn="No orders found"
          titleTe="ఆర్డర్లు కనుగొనబడలేదు"
          subtitleEn="Try clearing the search or create a new order."
          subtitleTe="సెర్చ్ మార్చండి లేదా కొత్త ఆర్డర్ నమోదు చేయండి."
          actionLabel={t.nav.newOrder}
          actionIcon={<Plus className="h-5 w-5" />}
          actionHref="/order/new"
        />
      ) : (
        <div className="space-y-2.5">
          {filteredOrders.map((ord) => {
            const garmentLabel = getGarmentLabel(ord.garment_type, lang);
            const firstPid =
              ord.categorized_photos?.cloth?.[0] ||
              ord.categorized_photos?.design?.[0] ||
              ord.photo_public_ids?.[0] ||
              "";
            const thumb = firstPid
              ? getCloudinaryThumbnailUrl(firstPid, 140)
              : "";

            return (
              <button
                key={ord.id}
                type="button"
                onClick={() => setManualOrderId(ord.id)}
                className="register-card w-full flex items-center gap-3 rounded-2xl p-3 text-left active:bg-[#FAF7F0] transition"
              >
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] flex items-center justify-center">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb}
                      alt={garmentLabel}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Scissors className="h-6 w-6 text-[#6B1D2F]/50" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-[#6B1D2F] px-2 py-0.5 text-xs font-black text-[#FAF7F0] tabular-nums">
                        #{ord.order_number}
                      </span>
                      {ord.order_kind === "alteration" && (
                        <span className="rounded-md bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                          {t.orderKinds.alteration}
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold text-[#1E1B4B]/60 tabular-nums">
                      {ord.delivery_date}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-base font-extrabold text-[#1E1B4B]">
                    {ord.customer_name}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-xs font-bold">
                    <span className="text-[#1E1B4B]/70">
                      {garmentLabel} × {ord.quantity} •{" "}
                      <span className="text-[#6B1D2F]">
                        {t.status[ord.status]}
                      </span>
                    </span>
                    <span
                      className={`tabular-nums ${
                        ord.balance_due > 0
                          ? "text-[#DC2626]"
                          : "text-[#16A34A]"
                      }`}
                    >
                      {ord.balance_due > 0
                        ? `₹${ord.balance_due.toFixed(0)} due`
                        : "Paid"}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Order Detail Overlay */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 overflow-y-auto register-paper"
        >
          <div className="tape-rule" />
          <div className="mx-auto max-w-xl px-4 pt-4 pb-12 space-y-4">
            {/* Top Bar */}
            <div className="flex items-start justify-between gap-2 border-b border-[#E2D9C8] pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-lg bg-[#6B1D2F] px-2.5 py-0.5 text-base font-black text-[#FAF7F0] tabular-nums">
                    #{selectedOrder.order_number}
                  </span>
                  <span className="rounded-lg bg-[#F3EDE0] px-2.5 py-0.5 text-xs font-bold text-[#1E1B4B]">
                    {selectedOrder.target_group
                      ? `${t.targets[selectedOrder.target_group]} - `
                      : ""}
                    {getGarmentLabel(selectedOrder.garment_type, lang)} ×{" "}
                    {selectedOrder.quantity}
                  </span>
                  {selectedOrder.order_kind === "alteration" && (
                    <span className="rounded-lg bg-[#FEF3C7] px-2 py-0.5 text-xs font-extrabold text-[#92400E]">
                      {t.orderKinds.alteration}
                    </span>
                  )}
                </div>
                <h2 className="mt-2 text-2xl font-black text-[#1E1B4B]">
                  {selectedOrder.customer_name}
                </h2>
                <a
                  href={`tel:${selectedOrder.customer_phone}`}
                  className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-bold text-[#6B1D2F] tabular-nums"
                >
                  <Phone className="h-4 w-4" />
                  {formatIndianPhoneDisplay(selectedOrder.customer_phone)}
                </a>
              </div>

              <button
                type="button"
                onClick={closeDetail}
                className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-2xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B]"
                aria-label={t.common.close}
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            {/* Cloth Tag + Mark Delivered Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowClothTag(true)}
                className="min-h-[56px] flex items-center justify-center gap-2 rounded-2xl border-2 border-[#1E1B4B] bg-[#FFFDF9] px-4 font-extrabold text-[#1E1B4B] active:scale-95 transition"
              >
                <Tag className="h-5 w-5" />
                <span>{t.orders.clothTag}</span>
              </button>

              {selectedOrder.status !== "delivered" && (
                <button
                  type="button"
                  onClick={() => setShowDeliveredSheet(true)}
                  className="min-h-[56px] flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] border border-[#CA8A04]/70 px-4 font-extrabold text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] active:translate-y-0.5 active:shadow-none transition"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  <span>{t.orders.markDelivered}</span>
                </button>
              )}
            </div>

            {/* Status Stepper */}
            <section className="register-card rounded-2xl p-3 space-y-2">
              <StatusStepper
                currentStatus={selectedOrder.status}
                disabled={statusMutation.isPending}
                onSelectStage={(stage) => {
                  if (stage === "delivered") {
                    setShowDeliveredSheet(true);
                  } else {
                    statusMutation.mutate({
                      orderId: selectedOrder.id,
                      status: stage,
                    });
                  }
                }}
              />
              {detailError && (
                <p className="rounded-xl bg-[#FEE2E2] p-2.5 text-xs font-bold text-[#DC2626]">
                  {detailError}
                </p>
              )}
            </section>

            {/* WhatsApp Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {selectedOrder.status === "ready" && (
                <WhatsAppButton
                  order={{
                    orderNumber: selectedOrder.order_number,
                    customerName: selectedOrder.customer_name,
                    customerPhone: selectedOrder.customer_phone,
                    customerLanguage: selectedOrder.customer_language,
                    garmentType: selectedOrder.garment_type,
                    quantity: selectedOrder.quantity,
                    deliveryDate: selectedOrder.delivery_date,
                    totalAmount: Number(selectedOrder.total_amount),
                    balanceDue: Number(selectedOrder.balance_due),
                  }}
                  mode="ready"
                />
              )}
              <WhatsAppButton
                order={{
                  orderNumber: selectedOrder.order_number,
                  customerName: selectedOrder.customer_name,
                  customerPhone: selectedOrder.customer_phone,
                  customerLanguage: selectedOrder.customer_language,
                  garmentType: selectedOrder.garment_type,
                  quantity: selectedOrder.quantity,
                  deliveryDate: selectedOrder.delivery_date,
                  totalAmount: Number(selectedOrder.total_amount),
                  balanceDue: Number(selectedOrder.balance_due),
                }}
                mode="receipt"
              />
            </div>

            {/* Categorized Fabric / Design / Measurement Ref Photos */}
            {photoCategories.some(
              (cat) => (selectedOrder.categorized_photos?.[cat]?.length || 0) > 0
            ) ? (
              <section className="space-y-3 rounded-2xl border-2 border-[#E7E0D2] bg-white p-4">
                {photoCategories.map((cat) => {
                  const pids = selectedOrder.categorized_photos?.[cat] || [];
                  if (pids.length === 0) return null;
                  return (
                    <div key={cat} className="space-y-1.5">
                      <div className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
                        {t.photos[cat]}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {pids.map((pid) => (
                          <a
                            key={pid}
                            href={getCloudinaryFullUrl(pid)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="overflow-hidden rounded-xl border-2 border-[#E7E0D2] bg-[#FAF7F0]"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={getCloudinaryFullUrl(pid)}
                              alt={t.photos[cat]}
                              className="h-36 w-full object-cover"
                            />
                          </a>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </section>
            ) : (
              selectedOrder.photo_public_ids?.length > 0 && (
                <section className="grid grid-cols-2 gap-2.5">
                  {selectedOrder.photo_public_ids.map((pid) => (
                    <a
                      key={pid}
                      href={getCloudinaryFullUrl(pid)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="overflow-hidden rounded-2xl border-2 border-[#E7E0D2] bg-white"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={getCloudinaryFullUrl(pid)}
                        alt="Fabric"
                        className="h-44 w-full object-cover"
                      />
                    </a>
                  ))}
                </section>
              )
            )}

            {/* Notes, Lining & Delivery */}
            <section className="register-card rounded-2xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#1E1B4B]/70 tabular-nums">
                  {t.orders.deliveryDate}:{" "}
                  <strong className="text-[#1E1B4B]">
                    {selectedOrder.delivery_date}
                  </strong>
                </span>
                <span
                  className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                    selectedOrder.lining_included
                      ? "bg-[#DCFCE7] text-[#15803D]"
                      : "bg-[#F3EDE0] text-[#1E1B4B]/70"
                  }`}
                >
                  {selectedOrder.lining_included
                    ? t.orders.liningIncluded
                    : t.orders.noLining}
                </span>
              </div>

              {selectedOrder.design_notes && (
                <div className="rounded-xl bg-[#FAF7F0] p-3 text-sm font-medium text-[#1E1B4B]">
                  <div className="text-[11px] font-bold uppercase text-[#6B1D2F] mb-0.5">
                    {t.orders.designNotes}
                  </div>
                  {selectedOrder.design_notes}
                </div>
              )}
            </section>

            {/* Frozen Specs Snapshot */}
            <section className="register-card rounded-2xl p-4 space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
                {t.orders.specsSnapshot}
              </h3>
              {Object.keys(selectedOrder.specs_snapshot || {}).length === 0 ? (
                <p className="text-sm text-[#1E1B4B]/60">
                  {t.customers.noMeasurements}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(selectedOrder.specs_snapshot || {}).map(
                    ([k, val]) => (
                      <div
                        key={k}
                        className="flex items-center justify-between rounded-xl border border-[#E7E0D2] bg-[#FAF7F0] px-3 py-2.5"
                      >
                        <span className="text-xs font-bold text-[#1E1B4B]/75">
                          {getMeasurementLabel(
                            selectedOrder.garment_type,
                            k,
                            lang
                          )}
                        </span>
                        <span className="text-base font-black text-[#1E1B4B] tabular-nums">
                          {String(val)}&Prime;
                        </span>
                      </div>
                    )
                  )}
                </div>
              )}
            </section>

            {/* Billing Summary */}
            <section className="register-card rounded-2xl p-4 space-y-2 text-sm font-bold">
              <div className="flex justify-between">
                <span className="text-[#1E1B4B]/70">
                  {t.orders.totalAmount}
                </span>
                <span className="tabular-nums">
                  ₹{Number(selectedOrder.total_amount).toFixed(0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#1E1B4B]/70">
                  {t.orders.advancePaid}
                </span>
                <span className="text-[#16A34A] tabular-nums">
                  ₹{Number(selectedOrder.total_paid).toFixed(0)}
                </span>
              </div>
              <div className="flex justify-between register-stitch pt-2 text-base font-black">
                <span>{t.orders.balanceDue}</span>
                <span
                  className={`tabular-nums ${
                    selectedOrder.balance_due > 0
                      ? "text-[#DC2626]"
                      : "text-[#16A34A]"
                  }`}
                >
                  ₹{Number(selectedOrder.balance_due).toFixed(0)}
                </span>
              </div>
            </section>
          </div>
        </div>
      )}

      {showClothTag && selectedOrder && (
        <ClothTagModal
          order={selectedOrder}
          onClose={() => setShowClothTag(false)}
        />
      )}

      {showDeliveredSheet && selectedOrder && (
        <DeliveredSheet
          order={selectedOrder}
          isSubmitting={deliverMutation.isPending}
          onClose={() => setShowDeliveredSheet(false)}
          onConfirm={async (amountCollected) => {
            await deliverMutation.mutateAsync({
              orderId: selectedOrder.id,
              amountCollected,
            });
          }}
        />
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-center text-sm font-bold text-[#6B1D2F]">
          Loading...
        </div>
      }
    >
      <OrdersContent />
    </Suspense>
  );
}
