"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Scissors,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useSettlePoornaMutation } from "@/lib/hooks/usePoornaTracker";
import type {
  PoornaSettleMode,
  PoornaStitchingSummary,
} from "@/lib/supabase/types";

interface PoornaSettleModalProps {
  open: boolean;
  onClose: () => void;
  summary: PoornaStitchingSummary;
  onSettled: () => void;
}

export function PoornaSettleModal({
  open,
  onClose,
  summary,
  onSettled,
}: PoornaSettleModalProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<PoornaSettleMode>("minus_counts");
  const [liningText, setLiningText] = useState("0");
  const [sadhaText, setSadhaText] = useState("0");
  const [note, setNote] = useState("");
  const [confirmResetStep, setConfirmResetStep] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const settleMutation = useSettlePoornaMutation();

  const outLining = Math.max(0, Number(summary.total_lining_count || 0));
  const outSadha = Math.max(0, Number(summary.total_sadha_count || 0));
  const outGrand = Math.max(0, Number(summary.grand_total_count || 0));
  const hasOutstanding = outLining > 0 || outSadha > 0;

  const parsedLining = Math.max(0, Math.floor(Number(liningText || 0)));
  const parsedSadha = Math.max(0, Math.floor(Number(sadhaText || 0)));

  const handleClose = () => {
    if (settleMutation.isPending) return;
    setErrorMsg(null);
    setConfirmResetStep(false);
    onClose();
  };

  const handleConfirm = async () => {
    setErrorMsg(null);
    if (!hasOutstanding) {
      setErrorMsg(t.poorna.noOutstanding);
      return;
    }

    if (mode === "reset_all") {
      if (!confirmResetStep) {
        setConfirmResetStep(true);
        return;
      }
      try {
        await settleMutation.mutateAsync({
          mode: "reset_all",
          note,
        });
        setLiningText("0");
        setSadhaText("0");
        setNote("");
        setConfirmResetStep(false);
        onSettled();
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t.common.error);
      }
      return;
    }

    if (parsedLining < 0 || parsedSadha < 0) {
      setErrorMsg(t.poorna.negativeCounts);
      return;
    }
    if (parsedLining === 0 && parsedSadha === 0) {
      setErrorMsg(t.poorna.invalidMinus);
      return;
    }
    if (parsedLining > outLining) {
      setErrorMsg(t.poorna.exceedsLining);
      return;
    }
    if (parsedSadha > outSadha) {
      setErrorMsg(t.poorna.exceedsSadha);
      return;
    }

    try {
      await settleMutation.mutateAsync({
        mode: "minus_counts",
        liningCount: parsedLining,
        sadhaCount: parsedSadha,
        note,
      });
      setLiningText("0");
      setSadhaText("0");
      setNote("");
      onSettled();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border-t sm:border border-[#E2D9C8] bg-[#FAF7F0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tape-rule" />
        <div className="p-5 pb-8 space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#E2D9C8] pb-3">
            <div>
              <h2 className="text-xl font-black text-[#6B1D2F]">
                {t.poorna.modalTitle}
              </h2>
              <p className="text-xs font-bold text-[#1E1B4B]/70 tabular-nums">
                {t.poorna.currentOutstanding}: {t.poorna.lining} {outLining} ·{" "}
                {t.poorna.sadha} {outSadha} ({t.poorna.grandTotal}: {outGrand})
              </p>
            </div>
            <button
              type="button"
              disabled={settleMutation.isPending}
              onClick={handleClose}
              aria-label={t.common.close}
              className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl text-[#1E1B4B]"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          {/* Settlement Mode Cards */}
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={() => {
                setMode("minus_counts");
                setConfirmResetStep(false);
                setErrorMsg(null);
              }}
              className={`min-h-[56px] flex items-start gap-3 rounded-2xl p-3.5 text-left transition ${
                mode === "minus_counts"
                  ? "border-2 border-[#6B1D2F] bg-[#FFFDF9] shadow-xs"
                  : "border border-[#E2D9C8] bg-[#FFFDF9]/65"
              }`}
            >
              <span
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  mode === "minus_counts"
                    ? "bg-[#6B1D2F] text-[#FAF7F0]"
                    : "bg-[#F3EDE0] text-[#1E1B4B]"
                }`}
              >
                <Scissors className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-black text-[#1E1B4B]">
                  {t.poorna.minusMode}
                </div>
                <p className="text-xs font-medium text-[#1E1B4B]/70">
                  {t.poorna.minusModeDesc}
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={!hasOutstanding}
              onClick={() => {
                setMode("reset_all");
                setConfirmResetStep(false);
                setErrorMsg(null);
              }}
              className={`min-h-[56px] flex items-start gap-3 rounded-2xl p-3.5 text-left transition disabled:opacity-50 ${
                mode === "reset_all"
                  ? "border-2 border-[#6B1D2F] bg-[#FFFDF9] shadow-xs"
                  : "border border-[#E2D9C8] bg-[#FFFDF9]/65"
              }`}
            >
              <span
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  mode === "reset_all"
                    ? "bg-[#6B1D2F] text-[#FAF7F0]"
                    : "bg-[#F3EDE0] text-[#1E1B4B]"
                }`}
              >
                <RotateCcw className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-black text-[#1E1B4B]">
                  {t.poorna.resetAllMode}
                </div>
                <p className="text-xs font-medium text-[#1E1B4B]/70">
                  {t.poorna.resetAllDesc}
                </p>
              </div>
            </button>
          </div>

          {/* Mode 1: Reset All to Zero */}
          {mode === "reset_all" && (
            <div className="rounded-2xl border-2 border-[#EAB308] bg-[#FEF3C7]/70 p-4 space-y-2.5 text-center">
              {hasOutstanding ? (
                <>
                  <div className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
                    {t.poorna.resetAllMode}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#E2D9C8] p-2">
                      <div className="text-[11px] font-bold text-[#1E1B4B]/65">
                        {t.poorna.lining}
                      </div>
                      <div className="text-xl font-black text-[#6B1D2F] tabular-nums">
                        -{outLining}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FFFDF9] border border-[#E2D9C8] p-2">
                      <div className="text-[11px] font-bold text-[#1E1B4B]/65">
                        {t.poorna.sadha}
                      </div>
                      <div className="text-xl font-black text-[#6B1D2F] tabular-nums">
                        -{outSadha}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#6B1D2F] p-2 text-[#FAF7F0]">
                      <div className="text-[11px] font-bold text-[#EAB308]">
                        {t.poorna.grandTotal}
                      </div>
                      <div className="text-xl font-black tabular-nums">
                        -{outGrand}
                      </div>
                    </div>
                  </div>
                  {confirmResetStep && (
                    <p className="rounded-xl bg-[#FFFDF9] border border-[#D97706]/40 px-3 py-2 text-xs font-extrabold text-[#B45309]">
                      {t.poorna.resetConfirmPrompt}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm font-bold text-[#1E1B4B]/75">
                  {t.poorna.noOutstanding}
                </p>
              )}
            </div>
          )}

          {/* Mode 2: Minus Specific Counts */}
          {mode === "minus_counts" && (
            <div className="space-y-3">
              {/* Minus Lining */}
              <div className="register-card rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="text-[#6B1D2F]">
                    {t.poorna.minusLiningLabel}
                  </span>
                  <span className="text-[#1E1B4B]/70 tabular-nums">
                    {t.poorna.availableLabel}: {outLining}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={t.poorna.decreaseLining}
                    onClick={() =>
                      setLiningText(String(Math.max(0, parsedLining - 1)))
                    }
                    className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] text-[#1E1B4B] active:scale-95"
                  >
                    <Minus className="h-5 w-5" />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={outLining}
                    step={1}
                    value={liningText}
                    onChange={(e) => {
                      setLiningText(e.target.value.replace(/\D/g, "") || "0");
                      if (errorMsg) setErrorMsg(null);
                    }}
                    aria-label={t.poorna.minusLiningLabel}
                    className="min-h-[56px] flex-1 min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] px-3 text-center text-2xl font-black tabular-nums text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={t.poorna.increaseLining}
                    onClick={() =>
                      setLiningText(
                        String(Math.min(outLining, parsedLining + 1))
                      )
                    }
                    className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] text-[#1E1B4B] active:scale-95"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {/* Minus Sadha */}
              <div className="register-card rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="text-[#6B1D2F]">
                    {t.poorna.minusSadhaLabel}
                  </span>
                  <span className="text-[#1E1B4B]/70 tabular-nums">
                    {t.poorna.availableLabel}: {outSadha}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={t.poorna.decreaseSadha}
                    onClick={() =>
                      setSadhaText(String(Math.max(0, parsedSadha - 1)))
                    }
                    className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] text-[#1E1B4B] active:scale-95"
                  >
                    <Minus className="h-5 w-5" />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={outSadha}
                    step={1}
                    value={sadhaText}
                    onChange={(e) => {
                      setSadhaText(e.target.value.replace(/\D/g, "") || "0");
                      if (errorMsg) setErrorMsg(null);
                    }}
                    aria-label={t.poorna.minusSadhaLabel}
                    className="min-h-[56px] flex-1 min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] px-3 text-center text-2xl font-black tabular-nums text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={t.poorna.increaseSadha}
                    onClick={() =>
                      setSadhaText(String(Math.min(outSadha, parsedSadha + 1)))
                    }
                    className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] text-[#1E1B4B] active:scale-95"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Optional Note */}
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.poorna.settleNotePlaceholder}
            className="min-h-[56px] w-full rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] px-3.5 text-sm font-medium text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
          />

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-[#FEE2E2] p-3 text-sm font-bold text-[#DC2626]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="button"
            disabled={settleMutation.isPending || !hasOutstanding}
            onClick={() => void handleConfirm()}
            className={`min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl px-4 text-base font-black shadow-[0_2px_0_#CA8A04] transition active:translate-y-0.5 active:shadow-none disabled:opacity-50 ${
              mode === "reset_all" && confirmResetStep
                ? "bg-[#6B1D2F] text-[#FAF7F0] border border-[#521423] shadow-none"
                : "bg-[#EAB308] text-[#1E1B4B] border border-[#CA8A04]/70"
            }`}
          >
            {settleMutation.isPending ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
            <span>
              {settleMutation.isPending
                ? t.poorna.settling
                : mode === "reset_all" && confirmResetStep
                ? t.poorna.confirmResetBtn
                : t.poorna.confirmSettlement}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
