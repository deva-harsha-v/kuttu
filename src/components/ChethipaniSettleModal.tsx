"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import {
  CheckCircle2,
  IndianRupee,
  Loader2,
  RotateCcw,
  Scissors,
  X,
} from "lucide-react";
import { createClient, formatSupabaseError } from "@/lib/supabase/client";
import type {
  ChethipaniLog,
  ChethipaniSettleMode,
  ChethipaniSummary,
} from "@/lib/supabase/types";
import { useI18n } from "@/lib/i18n/I18nProvider";

interface ChethipaniSettleModalProps {
  open: boolean;
  onClose: () => void;
  summary: ChethipaniSummary;
  defaultRate: number;
  onSettled: () => void;
}

export function ChethipaniSettleModal({
  open,
  onClose,
  summary,
  defaultRate,
  onSettled,
}: ChethipaniSettleModalProps) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);

  const [mode, setMode] = useState<ChethipaniSettleMode>("full_reset");
  const [blousesText, setBlousesText] = useState("");
  const [amountText, setAmountText] = useState("");
  const [workerName, setWorkerName] = useState("");
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const outBlouses = Math.max(0, Number(summary.outstanding_blouses || 0));
  const outAmount = Math.max(0, Number(summary.outstanding_amount || 0));
  const hasOutstanding = outBlouses > 0 || outAmount > 0;

  const parsedBlouses = Number(blousesText || 0);
  const calculatedBlouseAmount =
    Number.isFinite(parsedBlouses) && parsedBlouses > 0
      ? Math.round(parsedBlouses * defaultRate * 100) / 100
      : 0;
  const parsedAmount = Number(amountText || 0);

  const settleMutation = useMutation({
    mutationFn: async (): Promise<ChethipaniLog> => {
      setErrorMsg(null);
      if (!hasOutstanding) {
        throw new Error(t.chethipani.noOutstanding);
      }

      if (mode === "by_blouses") {
        if (!Number.isInteger(parsedBlouses) || parsedBlouses <= 0) {
          throw new Error(t.chethipani.invalidCount);
        }
        if (parsedBlouses > outBlouses) {
          throw new Error(t.chethipani.exceedsBlouses);
        }
        if (calculatedBlouseAmount > outAmount) {
          throw new Error(t.chethipani.exceedsAmount);
        }
      } else if (mode === "by_amount") {
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
          throw new Error(t.chethipani.invalidAmount);
        }
        if (parsedAmount > outAmount) {
          throw new Error(t.chethipani.exceedsAmount);
        }
      }

      const { data, error } = await supabase.rpc("settle_chethipani", {
        p_mode: mode,
        p_blouse_count: mode === "by_blouses" ? parsedBlouses : 0,
        p_amount: mode === "by_amount" ? parsedAmount : 0,
        p_rate_per_blouse: defaultRate,
        p_worker_name: workerName.trim() || null,
        p_note: note.trim() || null,
      });

      if (error) {
        throw new Error(error.message);
      }
      return data as ChethipaniLog;
    },
    onSuccess: async (settledRow) => {
      if (settledRow) {
        queryClient.setQueryData<InfiniteData<ChethipaniLog[]>>(
          ["chethipani_logs"],
          (curr) => {
            if (!curr) {
              return { pages: [[settledRow]], pageParams: [0] };
            }
            const already = curr.pages.some((p) =>
              p.some((r) => r.id === settledRow.id)
            );
            if (already) return curr;
            const firstPage = [settledRow, ...(curr.pages[0] || [])];
            return {
              ...curr,
              pages: [firstPage, ...curr.pages.slice(1)],
            };
          }
        );

        queryClient.setQueryData<ChethipaniSummary>(
          ["chethipani_summary"],
          (curr) => {
            if (!curr) return curr;
            return {
              ...curr,
              outstanding_blouses: Math.max(
                0,
                Number(curr.outstanding_blouses) + settledRow.blouse_count
              ),
              outstanding_amount: Math.max(
                0,
                Number(curr.outstanding_amount) + Number(settledRow.amount)
              ),
            };
          }
        );
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chethipani_summary"] }),
        queryClient.invalidateQueries({ queryKey: ["chethipani_logs"] }),
      ]);
      setBlousesText("");
      setAmountText("");
      setWorkerName("");
      setNote("");
      onSettled();
      onClose();
    },
    onError: (err) => {
      setErrorMsg(formatSupabaseError(err, t.common.error));
    },
  });

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border-t sm:border border-[#E2D9C8] bg-[#FAF7F0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tape-rule" />
        <div className="p-5 pb-8 space-y-4">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#E2D9C8] pb-3">
          <div>
            <h2 className="text-xl font-black text-[#6B1D2F]">
              {t.chethipani.settleModalTitle}
            </h2>
            <p className="text-xs font-bold text-[#1E1B4B]/70 tabular-nums">
              {t.chethipani.outstandingBalance}: {outBlouses}{" "}
              {outBlouses === 1
                ? t.chethipani.blouseSingular
                : t.chethipani.blousePlural}{" "}
              · ₹{outAmount.toLocaleString("en-IN")}
            </p>
          </div>
          <button
            type="button"
            disabled={settleMutation.isPending}
            onClick={onClose}
            aria-label={t.common.close}
            className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl text-[#1E1B4B]"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* Mode Selector Cards */}
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => {
              setMode("full_reset");
              setErrorMsg(null);
            }}
            className={`min-h-[56px] flex items-start gap-3 rounded-2xl border-2 p-3.5 text-left transition ${
              mode === "full_reset"
                ? "border-[#6B1D2F] bg-white shadow-xs"
                : "border-[#E7E0D2] bg-white/60"
            }`}
          >
            <span
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                mode === "full_reset"
                  ? "bg-[#6B1D2F] text-[#FAF7F0]"
                  : "bg-[#F3EDE0] text-[#1E1B4B]"
              }`}
            >
              <RotateCcw className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-black text-[#1E1B4B]">
                {t.chethipani.settleModeFull}
              </div>
              <p className="text-xs font-medium text-[#1E1B4B]/70">
                {t.chethipani.settleModeFullDesc}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode("by_blouses");
              setErrorMsg(null);
            }}
            className={`min-h-[56px] flex items-start gap-3 rounded-2xl border-2 p-3.5 text-left transition ${
              mode === "by_blouses"
                ? "border-[#6B1D2F] bg-white shadow-xs"
                : "border-[#E7E0D2] bg-white/60"
            }`}
          >
            <span
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                mode === "by_blouses"
                  ? "bg-[#6B1D2F] text-[#FAF7F0]"
                  : "bg-[#F3EDE0] text-[#1E1B4B]"
              }`}
            >
              <Scissors className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-black text-[#1E1B4B]">
                {t.chethipani.settleModeBlouses}
              </div>
              <p className="text-xs font-medium text-[#1E1B4B]/70">
                {t.chethipani.settleModeBlousesDesc}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode("by_amount");
              setErrorMsg(null);
            }}
            className={`min-h-[56px] flex items-start gap-3 rounded-2xl border-2 p-3.5 text-left transition ${
              mode === "by_amount"
                ? "border-[#6B1D2F] bg-white shadow-xs"
                : "border-[#E7E0D2] bg-white/60"
            }`}
          >
            <span
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                mode === "by_amount"
                  ? "bg-[#6B1D2F] text-[#FAF7F0]"
                  : "bg-[#F3EDE0] text-[#1E1B4B]"
              }`}
            >
              <IndianRupee className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-black text-[#1E1B4B]">
                {t.chethipani.settleModeAmount}
              </div>
              <p className="text-xs font-medium text-[#1E1B4B]/70">
                {t.chethipani.settleModeAmountDesc}
              </p>
            </div>
          </button>
        </div>

        {/* Mode-specific inputs */}
        {mode === "full_reset" && (
          <div className="rounded-2xl border-2 border-[#EAB308] bg-[#FEF3C7]/70 p-4 text-center">
            {hasOutstanding ? (
              <div className="space-y-1">
                <div className="text-xs font-bold uppercase tracking-wider text-[#6B1D2F]">
                  {t.chethipani.settleModeFull}
                </div>
                <div className="text-2xl font-black text-[#1E1B4B] tabular-nums">
                  -{outBlouses}{" "}
                  {outBlouses === 1
                    ? t.chethipani.blouseSingular
                    : t.chethipani.blousePlural}{" "}
                  · -₹{outAmount.toLocaleString("en-IN")}
                </div>
              </div>
            ) : (
              <p className="text-sm font-bold text-[#1E1B4B]/75">
                {t.chethipani.noOutstanding}
              </p>
            )}
          </div>
        )}

        {mode === "by_blouses" && (
          <div className="rounded-2xl border-2 border-[#E7E0D2] bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#1E1B4B]/70">
              <span>{t.chethipani.blousesToSettle}</span>
              <span className="tabular-nums text-[#6B1D2F]">
                @ ₹{defaultRate} = ₹{calculatedBlouseAmount.toLocaleString("en-IN")}
              </span>
            </div>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={outBlouses}
              step={1}
              value={blousesText}
              onChange={(e) => {
                setBlousesText(e.target.value.replace(/\D/g, ""));
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="0"
              className="min-h-[56px] w-full rounded-xl border-2 border-[#E7E0D2] bg-[#FAF7F0] px-4 text-2xl font-black tabular-nums text-[#1E1B4B] focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
            />
            {outBlouses > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {[5, 10, 15, outBlouses]
                  .filter((v, i, a) => v > 0 && v <= outBlouses && a.indexOf(v) === i)
                  .map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBlousesText(String(preset))}
                      className="min-h-[44px] rounded-xl border border-[#E7E0D2] bg-[#FAF7F0] px-3 text-xs font-extrabold text-[#1E1B4B] tabular-nums active:bg-[#EAB308]/35"
                    >
                      {preset === outBlouses ? `All (${preset})` : preset}
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}

        {mode === "by_amount" && (
          <div className="rounded-2xl border-2 border-[#E7E0D2] bg-white p-3.5 space-y-2">
            <label className="block text-xs font-bold text-[#1E1B4B]/70">
              {t.chethipani.rupeesToSettle}
            </label>
            <div className="relative">
              <IndianRupee className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-[#1E1B4B]/60" />
              <input
                type="number"
                inputMode="decimal"
                min={1}
                max={outAmount}
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="0"
                className="min-h-[56px] w-full rounded-xl border-2 border-[#E7E0D2] bg-[#FAF7F0] pl-10 pr-4 text-2xl font-black tabular-nums text-[#1E1B4B] focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Optional Worker Name & Note */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={workerName}
            onChange={(e) => setWorkerName(e.target.value)}
            placeholder={t.chethipani.workerNamePlaceholder}
            className="min-h-[56px] w-full rounded-2xl border-2 border-[#E7E0D2] bg-white px-3.5 text-sm font-bold text-[#1E1B4B] focus:border-[#6B1D2F] focus:outline-none"
          />
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.chethipani.notePlaceholder}
            className="min-h-[56px] w-full rounded-2xl border-2 border-[#E7E0D2] bg-white px-3.5 text-sm font-medium text-[#1E1B4B] focus:border-[#6B1D2F] focus:outline-none"
          />
        </div>

        {errorMsg && (
          <p className="rounded-xl bg-[#FEE2E2] p-3 text-xs font-bold text-[#DC2626]">
            {errorMsg}
          </p>
        )}

        <button
          type="button"
          disabled={
            settleMutation.isPending ||
            !hasOutstanding ||
            (mode === "by_blouses" && outBlouses <= 0) ||
            (mode === "by_amount" && outAmount <= 0)
          }
          onClick={() => settleMutation.mutate()}
          className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] px-4 text-base font-black text-[#1E1B4B] shadow-sm active:scale-95 disabled:opacity-50"
        >
          {settleMutation.isPending ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <CheckCircle2 className="h-5 w-5" />
          )}
          <span>
            {settleMutation.isPending
              ? t.chethipani.settling
              : t.chethipani.confirmSettle}
          </span>
        </button>
        </div>
      </div>
    </div>
  );
}
