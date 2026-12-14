"use client";

import React from "react";
import { Check } from "lucide-react";
import type { OrderStatus } from "@/lib/supabase/types";
import { useI18n } from "@/lib/i18n/I18nProvider";

export const ORDER_STAGES: OrderStatus[] = [
  "pending",
  "cutting",
  "stitching",
  "ready",
  "delivered",
];

interface StatusStepperProps {
  currentStatus: OrderStatus;
  onSelectStage: (stage: OrderStatus) => void;
  disabled?: boolean;
}

export function StatusStepper({
  currentStatus,
  onSelectStage,
  disabled = false,
}: StatusStepperProps) {
  const { t } = useI18n();
  const currentIdx = ORDER_STAGES.indexOf(currentStatus);

  return (
    <div className="flex items-stretch gap-1.5 overflow-x-auto pb-1">
      {ORDER_STAGES.map((stage, idx) => {
        const isCurrent = stage === currentStatus;
        const isDone = idx < currentIdx;

        return (
          <button
            key={stage}
            type="button"
            disabled={disabled}
            onClick={() => onSelectStage(stage)}
            className={`min-h-[56px] min-w-[70px] flex-1 flex flex-col items-center justify-center rounded-xl px-2 py-1.5 text-xs font-bold transition active:scale-95 ${
              isCurrent
                ? stage === "ready"
                  ? "border-2 border-[#16A34A] bg-[#DCFCE7] text-[#15803D]"
                  : stage === "delivered"
                  ? "border-2 border-[#1E1B4B] bg-[#1E1B4B] text-[#FAF7F0]"
                  : "border-2 border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0]"
                : isDone
                ? "border border-[#6B1D2F]/35 bg-[#6B1D2F]/10 text-[#6B1D2F]"
                : "border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B]/65"
            }`}
          >
            <span className="flex items-center gap-1">
              {isDone && <Check className="h-3.5 w-3.5 stroke-[3]" />}
              <span>{idx + 1}</span>
            </span>
            <span className="mt-0.5 leading-tight text-center">
              {t.status[stage]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
