"use client";

import React from "react";
import { X, Scissors } from "lucide-react";
import { getGarmentLabel } from "@/config/garmentTemplates";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { OrderWithDetails } from "@/lib/supabase/types";

interface ClothTagModalProps {
  order: OrderWithDetails;
  onClose: () => void;
}

export function ClothTagModal({ order, onClose }: ClothTagModalProps) {
  const { lang, t } = useI18n();
  const garmentLabel = getGarmentLabel(order.garment_type, lang);
  const targetLabel = order.target_group
    ? t.targets[order.target_group]
    : "";

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#1E1B4B] text-[#FAF7F0] p-6"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[#EAB308]">
          <Scissors className="h-6 w-6" />
          <span className="text-sm font-bold uppercase tracking-widest">
            {t.orders.clothTag}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-2xl bg-white/10 text-white active:scale-95"
          aria-label={t.common.close}
        >
          <X className="h-7 w-7" />
        </button>
      </div>

      <div className="my-auto overflow-hidden rounded-3xl border-2 border-[#EAB308] bg-[#FAF7F0] text-[#1E1B4B] shadow-2xl">
        <div className="tape-rule" />
        <div className="flex flex-col items-center text-center px-6 py-9">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#6B1D2F]">
            SLIP NUMBER
          </span>
          <div className="mt-2 text-7xl font-black tracking-tight tabular-nums text-[#6B1D2F]">
            #{order.order_number}
          </div>

          <div className="my-6 w-full register-stitch" />

          <div className="text-2xl font-extrabold text-[#1E1B4B]">
            {order.customer_name}
          </div>
          <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#EAB308] border border-[#CA8A04]/60 px-5 py-2 text-lg font-bold text-[#1E1B4B]">
            <span>
              {targetLabel ? `${targetLabel} - ` : ""}
              {garmentLabel}
            </span>
            <span className="tabular-nums">× {order.quantity}</span>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-sm font-bold">
            <span className="rounded-lg border border-[#E2D9C8] bg-[#FFFDF9] px-3 py-1.5 tabular-nums">
              {t.orders.deliveryDate}: {order.delivery_date}
            </span>
            {order.order_kind === "alteration" && (
              <span className="rounded-lg bg-[#FEF3C7] px-3 py-1.5 text-[#92400E]">
                {t.orderKinds.alteration}
              </span>
            )}
            <span
              className={`rounded-lg px-3 py-1.5 ${
                order.lining_included
                  ? "bg-[#DCFCE7] text-[#15803D]"
                  : "bg-[#F3EDE0] text-[#1E1B4B]/70"
              }`}
            >
              {order.lining_included
                ? t.orders.liningIncluded
                : t.orders.noLining}
            </span>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onClose}
        className="min-h-[56px] w-full rounded-2xl bg-[#EAB308] text-lg font-extrabold text-[#1E1B4B] active:scale-95"
      >
        {t.common.close}
      </button>
    </div>
  );
}
