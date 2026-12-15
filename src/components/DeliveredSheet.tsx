"use client";

import React, { useState } from "react";
import { CheckCircle2, IndianRupee, Loader2, X } from "lucide-react";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { formatSupabaseError } from "@/lib/supabase/client";
import {
  pickValidationMessage,
  validateDeliveredCollection,
} from "@/lib/validation";
import type { OrderWithDetails } from "@/lib/supabase/types";

interface DeliveredSheetProps {
  order: OrderWithDetails;
  onConfirm: (amountCollected: number) => Promise<void>;
  onClose: () => void;
  isSubmitting?: boolean;
}

export function DeliveredSheet({
  order,
  onConfirm,
  onClose,
  isSubmitting = false,
}: DeliveredSheetProps) {
  const { lang, t } = useI18n();
  const balanceDue = Math.max(0, Number(order.balance_due || 0));
  const [partialText, setPartialText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const executeConfirm = async (amount: number) => {
    setErrorMsg(null);
    try {
      await onConfirm(amount);
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, t.common.error));
    }
  };

  const handlePartialSubmit = async () => {
    const { value, error } = validateDeliveredCollection(
      partialText,
      balanceDue
    );
    if (error || value === null) {
      setErrorMsg(error ? pickValidationMessage(error, lang) : t.common.error);
      return;
    }
    await executeConfirm(value);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-t-3xl border-t border-[#E2D9C8] bg-[#FAF7F0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tape-rule" />
        <div className="p-5 pb-8">
        <div className="flex items-center justify-between pb-3 border-b border-[#E2D9C8]">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#6B1D2F] tabular-nums">
              #{order.order_number} • {order.customer_name}
            </span>
            <h2 className="text-xl font-extrabold text-[#1E1B4B]">
              {t.orders.deliveredSheetTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl text-[#1E1B4B]"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {balanceDue > 0 ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border-2 border-[#EAB308] bg-[#FEF3C7]/60 p-4 text-center">
              <p className="text-sm font-semibold text-[#1E1B4B]/80">
                {t.orders.balanceDue}
              </p>
              <p className="mt-1 text-3xl font-black text-[#1E1B4B] tabular-nums">
                ₹{balanceDue.toFixed(0)}{" "}
                <span className="text-lg font-bold">
                  {t.orders.balancePrompt}
                </span>
              </p>
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void executeConfirm(balanceDue)}
              className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#16A34A] px-4 text-base font-extrabold text-white shadow-sm active:scale-95 disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
              <span>
                {t.orders.yesFullBalance} (₹{balanceDue.toFixed(0)})
              </span>
            </button>

            <div className="rounded-2xl border border-[#E7E0D2] bg-white p-3 space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-[#1E1B4B]/70">
                {t.orders.partialAmount}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#1E1B4B]/60" />
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    max={balanceDue}
                    value={partialText}
                    onChange={(e) => {
                      setPartialText(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="0"
                    className="min-h-[56px] w-full rounded-xl border-2 border-[#E7E0D2] bg-[#FAF7F0] pl-9 pr-3 text-lg font-bold tabular-nums text-[#1E1B4B] focus:border-[#6B1D2F] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handlePartialSubmit}
                  className="min-h-[56px] flex items-center justify-center gap-1.5 rounded-xl bg-[#EAB308] px-4 text-sm font-extrabold text-[#1E1B4B] active:scale-95 disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{t.orders.collectPartial}</span>
                </button>
              </div>
              {errorMsg && (
                <p className="text-xs font-semibold text-[#DC2626]">
                  {errorMsg}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void executeConfirm(0)}
              className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-[#E7E0D2] bg-white px-4 text-base font-bold text-[#1E1B4B] active:scale-95 disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-5 w-5 animate-spin" />}
              <span>{t.orders.zeroCredit}</span>
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl bg-[#DCFCE7] p-4 text-center font-bold text-[#15803D]">
              {t.today.paidFull} ✓
            </div>
            {errorMsg && (
              <p className="rounded-xl bg-[#FEE2E2] p-3 text-xs font-bold text-[#DC2626]">
                {errorMsg}
              </p>
            )}
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void executeConfirm(0)}
              className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#1E1B4B] px-4 text-base font-extrabold text-[#FAF7F0] active:scale-95 disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
              <span>{t.orders.markDelivered}</span>
            </button>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
