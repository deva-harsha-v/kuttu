"use client";

import React, { useRef, useState } from "react";
import {
  ArrowRight,
  Clock,
  CloudOff,
  Scissors,
  Sparkles,
} from "lucide-react";
import { getGarmentLabel } from "@/config/garmentTemplates";
import { getCloudinaryThumbnailUrl } from "@/lib/cloudinary";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { DashboardOrder, OrderStatus } from "@/lib/supabase/types";
import { WhatsAppButton } from "./WhatsAppButton";

const NEXT_STAGE: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: "cutting",
  cutting: "stitching",
  stitching: "ready",
};

interface OrderCardProps {
  order: DashboardOrder;
  onAdvanceStage?: (order: DashboardOrder, nextStatus: OrderStatus) => void;
  onOpenDetail?: (order: DashboardOrder) => void;
}

export function OrderCard({
  order,
  onAdvanceStage,
  onOpenDetail,
}: OrderCardProps) {
  const { lang, t } = useI18n();
  const [swipeOffset, setSwipeOffset] = useState(0);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);

  const nextStage = NEXT_STAGE[order.status];
  const canAdvance = Boolean(nextStage && onAdvanceStage && !order.is_pending_sync);

  const garmentLabel = getGarmentLabel(order.garment_type, lang);
  const firstPublicId =
    order.categorized_photos?.cloth?.[0] ||
    order.categorized_photos?.design?.[0] ||
    order.photo_public_ids?.[0] ||
    "";

  const thumbUrl = firstPublicId
    ? getCloudinaryThumbnailUrl(firstPublicId, 160)
    : order.local_preview_urls?.[0] || "";

  const bucketStyle =
    order.bucket === "overdue"
      ? "bg-[#FEE2E2] text-[#DC2626] border-[#DC2626]/30"
      : order.bucket === "today"
      ? "bg-[#FEF3C7] text-[#D97706] border-[#D97706]/30"
      : order.bucket === "ready"
      ? "bg-[#DCFCE7] text-[#16A34A] border-[#16A34A]/30"
      : "bg-[#DBEAFE] text-[#2563EB] border-[#2563EB]/30";

  const bucketLabel =
    order.bucket === "overdue"
      ? t.today.overdue
      : order.bucket === "today"
      ? t.today.dueToday
      : order.bucket === "ready"
      ? t.today.ready
      : t.today.upcoming;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!canAdvance) return;
    startXRef.current = e.touches[0].clientX;
    startYRef.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!canAdvance || startXRef.current === null || startYRef.current === null)
      return;
    const dx = e.touches[0].clientX - startXRef.current;
    const dy = Math.abs(e.touches[0].clientY - startYRef.current);
    if (dy > 30 && dx < 30) {
      return;
    }
    if (dx > 0) {
      setSwipeOffset(Math.min(dx, 110));
    }
  };

  const handleTouchEnd = () => {
    if (canAdvance && nextStage && swipeOffset > 72) {
      onAdvanceStage?.(order, nextStage);
    }
    setSwipeOffset(0);
    startXRef.current = null;
    startYRef.current = null;
  };

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {canAdvance && swipeOffset > 12 && (
        <div className="absolute inset-0 flex items-center bg-[#EAB308] px-5 text-[#1E1B4B] font-extrabold rounded-2xl">
          <ArrowRight className="h-5 w-5 mr-2" />
          <span>
            {t.today.advanceStage} → {nextStage ? t.status[nextStage] : ""}
          </span>
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={() => onOpenDetail?.(order)}
        style={{
          transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined,
          transition: swipeOffset ? "none" : "transform 180ms ease-out",
        }}
        className="register-card relative cursor-pointer rounded-2xl p-3.5 active:bg-[#FAF7F0] transition-colors"
      >
        <div className="flex items-start gap-3">
          {/* Fabric thumbnail */}
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] flex items-center justify-center">
            {thumbUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumbUrl}
                alt={garmentLabel}
                className="h-full w-full object-cover"
              />
            ) : (
              <Scissors className="h-6 w-6 text-[#6B1D2F]/45" />
            )}
          </div>

          {/* Main details */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                {order.is_pending_sync ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#FEF3C7] px-2 py-0.5 text-xs font-bold text-[#D97706]">
                    <CloudOff className="h-3.5 w-3.5" />
                    {t.today.pendingSync}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-md bg-[#6B1D2F] px-2 py-0.5 text-xs font-extrabold tracking-wide text-[#FAF7F0] tabular-nums">
                    #{order.order_number}
                  </span>
                )}
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${bucketStyle}`}
                >
                  {bucketLabel}
                </span>
                {order.order_kind === "alteration" && (
                  <span className="inline-flex items-center rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                    {t.orderKinds.alteration}
                  </span>
                )}
              </div>

              <span className="text-[11px] font-bold text-[#1E1B4B]/60 tabular-nums flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {order.delivery_date}
              </span>
            </div>

            <h3 className="mt-1.5 truncate text-base font-extrabold text-[#1E1B4B] leading-snug">
              {order.customer_name}
            </h3>

            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              <span className="rounded-md bg-[#F3EDE0] px-2 py-0.5 text-[#1E1B4B]">
                {garmentLabel} • {t.today.qty}:{" "}
                <span className="tabular-nums font-bold">{order.quantity}</span>
              </span>
              <span className="rounded-md bg-[#6B1D2F]/10 px-2 py-0.5 text-[#6B1D2F]">
                {t.status[order.status]}
              </span>
              {order.balance_due > 0 ? (
                <span className="ml-auto font-extrabold text-[#DC2626] tabular-nums">
                  {t.today.balanceDue}: ₹{Number(order.balance_due).toFixed(0)}
                </span>
              ) : (
                <span className="ml-auto font-bold text-[#16A34A]">
                  {t.today.paidFull}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Bottom action row */}
        {(canAdvance || order.status === "ready") && (
          <div
            className="mt-3 flex items-center gap-2 pt-2.5 register-stitch"
            onClick={(e) => e.stopPropagation()}
          >
            {canAdvance && nextStage && (
              <button
                type="button"
                onClick={() => onAdvanceStage?.(order, nextStage)}
                className="min-h-[56px] flex-1 flex items-center justify-center gap-2 rounded-xl bg-[#EAB308] border border-[#CA8A04]/70 px-3 text-sm font-extrabold text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] active:translate-y-0.5 active:shadow-none transition"
              >
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>
                  {t.today.advanceStage}: {t.status[nextStage]}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            )}

            {order.status === "ready" && (
              <WhatsAppButton
                order={{
                  orderNumber: order.order_number,
                  customerName: order.customer_name,
                  customerPhone: order.customer_phone,
                  customerLanguage: order.customer_language,
                  garmentType: order.garment_type,
                  quantity: order.quantity,
                  deliveryDate: order.delivery_date,
                  totalAmount: Number(order.total_amount),
                  balanceDue: Number(order.balance_due),
                }}
                mode="ready"
                compact
                className="flex-1"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
