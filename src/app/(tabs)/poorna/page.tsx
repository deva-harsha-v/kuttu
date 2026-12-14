"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Send,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PoornaSettleModal } from "@/components/PoornaSettleModal";
import {
  EMPTY_POORNA_SUMMARY,
  useGivePoornaMutation,
  usePoornaLogs,
  usePoornaSummary,
} from "@/lib/hooks/usePoornaTracker";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { PoornaStitchingLog } from "@/lib/supabase/types";

function getIstDateKey(isoTimestamp: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(isoTimestamp));
}

function formatIstDateHeading(
  dateKey: string,
  todayLabel: string,
  yesterdayLabel: string
): string {
  const todayKey = getIstDateKey(new Date().toISOString());
  const yestKey = getIstDateKey(new Date(Date.now() - 86_400_000).toISOString());

  if (dateKey === todayKey) return todayLabel;
  if (dateKey === yestKey) return yesterdayLabel;

  const [y, m, d] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatIstTime(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export default function PoornaPage() {
  const { lang, setLang, t } = useI18n();
  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryIsError,
    error: summaryError,
    refetch: refetchSummary,
  } = usePoornaSummary();

  const {
    data: historyPages,
    isLoading: historyLoading,
    isError: historyIsError,
    error: historyError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch: refetchHistory,
  } = usePoornaLogs();

  const giveMutation = useGivePoornaMutation();

  const [liningText, setLiningText] = useState("0");
  const [sadhaText, setSadhaText] = useState("0");
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [settleModalOpen, setSettleModalOpen] = useState(false);

  const parsedLining = Math.max(0, Math.floor(Number(liningText || 0)));
  const parsedSadha = Math.max(0, Math.floor(Number(sadhaText || 0)));
  const batchTotal = parsedLining + parsedSadha;

  const currentSummary = summary ?? EMPTY_POORNA_SUMMARY;
  const blouseWord = (count: number) =>
    Math.abs(count) === 1 ? t.poorna.blouseSingular : t.poorna.blousePlural;

  const groupedLogs = useMemo(() => {
    const rows = historyPages?.pages.flat() ?? [];
    const groups: { dateKey: string; items: PoornaStitchingLog[] }[] = [];
    const map = new Map<string, PoornaStitchingLog[]>();
    for (const row of rows) {
      const key = getIstDateKey(row.recorded_at);
      const bucket = map.get(key);
      if (bucket) {
        bucket.push(row);
      } else {
        const next = [row];
        map.set(key, next);
        groups.push({ dateKey: key, items: next });
      }
    }
    return groups;
  }, [historyPages]);

  const handleGiveSubmit = async () => {
    setFeedback(null);
    if (parsedLining < 0 || parsedSadha < 0) {
      setFeedback({ type: "error", text: t.poorna.negativeCounts });
      return;
    }
    if (parsedLining === 0 && parsedSadha === 0) {
      setFeedback({ type: "error", text: t.poorna.invalidCounts });
      return;
    }

    try {
      await giveMutation.mutateAsync({
        liningCount: parsedLining,
        sadhaCount: parsedSadha,
        note,
      });
      setLiningText("0");
      setSadhaText("0");
      setNote("");
      setFeedback({ type: "success", text: t.poorna.givenSuccess });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : t.common.error,
      });
    }
  };

  return (
    <div className="px-4 pt-4 pb-8 space-y-4">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/today"
            aria-label={t.poorna.backToToday}
            className="min-h-[48px] min-w-[48px] shrink-0 flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B] shadow-2xs"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-black tracking-tight text-[#6B1D2F]">
              {t.poorna.title}
            </h1>
            <p className="truncate text-xs font-semibold text-[#1E1B4B]/65">
              {t.poorna.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setLang(lang === "en" ? "te" : "en")}
          className="min-h-[44px] shrink-0 rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] px-3 text-xs font-extrabold text-[#6B1D2F] shadow-2xs active:bg-[#F3EDE0]"
        >
          {lang === "en" ? "తెలుగు" : "EN"}
        </button>
      </header>

      {/* Error Banner */}
      {(summaryIsError || historyIsError) && (
        <div className="rounded-2xl border border-[#DC2626]/40 bg-[#FEE2E2] p-3.5 text-xs font-bold text-[#B91C1C] space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              {(summaryError instanceof Error && summaryError.message) ||
                (historyError instanceof Error && historyError.message) ||
                t.common.error}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void refetchSummary();
              void refetchHistory();
            }}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#6B1D2F] px-3 text-xs font-extrabold text-[#FAF7F0]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t.calendar.retry}</span>
          </button>
        </div>
      )}

      {/* Top Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Card 1: Today's Given */}
        <section className="register-card overflow-hidden rounded-2xl">
          <div className="h-1 bg-[#EAB308]" />
          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
                {t.poorna.todayGiven}
              </span>
              <span className="rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-black text-[#B45309] tabular-nums">
                {t.poorna.dayTotal}: {currentSummary.today_total_count}
              </span>
            </div>

            {summaryLoading ? (
              <div className="h-14 w-full rounded-xl skeleton-shimmer" />
            ) : (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-[#FAF7F0] border border-[#E2D9C8] py-2 px-1">
                  <div className="text-[11px] font-bold text-[#1E1B4B]/65 truncate">
                    {t.poorna.lining}
                  </div>
                  <div className="text-2xl font-black text-[#1E1B4B] tabular-nums">
                    {currentSummary.today_lining_count}
                  </div>
                </div>
                <div className="rounded-xl bg-[#FAF7F0] border border-[#E2D9C8] py-2 px-1">
                  <div className="text-[11px] font-bold text-[#1E1B4B]/65 truncate">
                    {t.poorna.sadha}
                  </div>
                  <div className="text-2xl font-black text-[#1E1B4B] tabular-nums">
                    {currentSummary.today_sadha_count}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F3EDE0] border border-[#D8CEBB] py-2 px-1">
                  <div className="text-[11px] font-bold text-[#6B1D2F] truncate">
                    {t.poorna.dayTotal}
                  </div>
                  <div className="text-2xl font-black text-[#6B1D2F] tabular-nums">
                    {currentSummary.today_total_count}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Card 2: Total with Poorna */}
        <section className="rounded-2xl border border-[#521423] bg-[#6B1D2F] p-4 text-[#FAF7F0] shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-[#EAB308]">
              {t.poorna.totalWithPoorna}
            </span>
            <span className="text-xs font-bold text-[#FAF7F0]/80 tabular-nums">
              {currentSummary.grand_total_count}{" "}
              {blouseWord(currentSummary.grand_total_count)}
            </span>
          </div>

          {summaryLoading ? (
            <div className="h-14 w-full rounded-xl bg-white/15" />
          ) : (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white/10 py-2 px-1">
                <div className="text-[11px] font-bold text-[#FAF7F0]/80 truncate">
                  {t.poorna.liningTotal}
                </div>
                <div className="text-2xl font-black text-[#FAF7F0] tabular-nums">
                  {currentSummary.total_lining_count}
                </div>
              </div>
              <div className="rounded-xl bg-white/10 py-2 px-1">
                <div className="text-[11px] font-bold text-[#FAF7F0]/80 truncate">
                  {t.poorna.sadhaTotal}
                </div>
                <div className="text-2xl font-black text-[#FAF7F0] tabular-nums">
                  {currentSummary.total_sadha_count}
                </div>
              </div>
              <div className="rounded-xl bg-[#EAB308] py-2 px-1 text-[#1E1B4B]">
                <div className="text-[11px] font-extrabold truncate">
                  {t.poorna.grandTotal}
                </div>
                <div className="text-2xl font-black tabular-nums">
                  {currentSummary.grand_total_count}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSettleModalOpen(true)}
            className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-xl bg-[#FAF7F0] px-3 text-sm font-black text-[#6B1D2F] shadow-xs active:scale-95 transition"
          >
            <RotateCcw className="h-4 w-4 shrink-0" />
            <span>{t.poorna.resetMinusBtn}</span>
          </button>
        </section>
      </div>

      {/* Dual Quick-Entry Panel */}
      <section className="register-card rounded-3xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-[#6B1D2F]">
            {t.poorna.entryTitle}
          </h2>
          {batchTotal > 0 && (
            <span className="rounded-lg bg-[#6B1D2F]/10 px-2.5 py-1 text-xs font-black text-[#6B1D2F] tabular-nums">
              +{batchTotal} {blouseWord(batchTotal)}
            </span>
          )}
        </div>

        {/* A. Lining Blouse Counter */}
        <div className="rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-black text-[#6B1D2F]">
              {t.poorna.liningBlouse}
            </span>
            <span className="text-xs font-bold text-[#1E1B4B]/60 tabular-nums">
              +{parsedLining}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={t.poorna.decreaseLining}
              onClick={() => {
                setLiningText(String(Math.max(0, parsedLining - 1)));
                if (feedback) setFeedback(null);
              }}
              className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B] active:scale-95"
            >
              <Minus className="h-5 w-5" />
            </button>

            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={liningText}
              onChange={(e) => {
                setLiningText(e.target.value.replace(/\D/g, "") || "0");
                if (feedback) setFeedback(null);
              }}
              aria-label={t.poorna.liningBlouse}
              className="min-h-[56px] flex-1 min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] px-3 text-center text-3xl font-black tabular-nums text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:outline-none"
            />

            <button
              type="button"
              aria-label={t.poorna.increaseLining}
              onClick={() => {
                setLiningText(String(parsedLining + 1));
                if (feedback) setFeedback(null);
              }}
              className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B] active:scale-95"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 5].map((inc) => (
              <button
                key={`lining-${inc}`}
                type="button"
                onClick={() => {
                  setLiningText(String(parsedLining + inc));
                  if (feedback) setFeedback(null);
                }}
                className="min-h-[48px] rounded-xl border border-[#CA8A04]/45 bg-[#EAB308]/15 text-sm font-black tabular-nums text-[#1E1B4B] active:bg-[#EAB308]"
              >
                +{inc}
              </button>
            ))}
          </div>
        </div>

        {/* B. Sadha Blouse Counter */}
        <div className="rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-black text-[#1E1B4B]">
              {t.poorna.sadhaBlouse}
            </span>
            <span className="text-xs font-bold text-[#1E1B4B]/60 tabular-nums">
              +{parsedSadha}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={t.poorna.decreaseSadha}
              onClick={() => {
                setSadhaText(String(Math.max(0, parsedSadha - 1)));
                if (feedback) setFeedback(null);
              }}
              className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B] active:scale-95"
            >
              <Minus className="h-5 w-5" />
            </button>

            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={sadhaText}
              onChange={(e) => {
                setSadhaText(e.target.value.replace(/\D/g, "") || "0");
                if (feedback) setFeedback(null);
              }}
              aria-label={t.poorna.sadhaBlouse}
              className="min-h-[56px] flex-1 min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] px-3 text-center text-3xl font-black tabular-nums text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:outline-none"
            />

            <button
              type="button"
              aria-label={t.poorna.increaseSadha}
              onClick={() => {
                setSadhaText(String(parsedSadha + 1));
                if (feedback) setFeedback(null);
              }}
              className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B] active:scale-95"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 5].map((inc) => (
              <button
                key={`sadha-${inc}`}
                type="button"
                onClick={() => {
                  setSadhaText(String(parsedSadha + inc));
                  if (feedback) setFeedback(null);
                }}
                className="min-h-[48px] rounded-xl border border-[#CA8A04]/45 bg-[#EAB308]/15 text-sm font-black tabular-nums text-[#1E1B4B] active:bg-[#EAB308]"
              >
                +{inc}
              </button>
            ))}
          </div>
        </div>

        {/* C. Optional Note */}
        <div>
          <label
            htmlFor="poorna-note"
            className="block text-xs font-extrabold uppercase tracking-wider text-[#1E1B4B]/70 mb-1"
          >
            {t.poorna.noteLabel}
          </label>
          <input
            id="poorna-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.poorna.notePlaceholder}
            className="min-h-[56px] w-full rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] px-3.5 text-sm font-medium text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
          />
        </div>

        {/* D. Primary Yellow Action */}
        <button
          type="button"
          disabled={giveMutation.isPending}
          onClick={() => void handleGiveSubmit()}
          className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] border border-[#CA8A04]/70 px-4 text-base font-black text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] active:translate-y-0.5 active:shadow-none transition disabled:opacity-60"
        >
          {giveMutation.isPending ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Send className="h-5 w-5" />
          )}
          <span>
            {giveMutation.isPending ? t.poorna.giving : t.poorna.giveToPoorna}
          </span>
        </button>

        {feedback && (
          <p
            className={`flex items-center gap-2 rounded-xl p-3 text-sm font-bold ${
              feedback.type === "error"
                ? "bg-[#FEE2E2] text-[#DC2626]"
                : "bg-[#DCFCE7] text-[#15803D]"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </p>
        )}
      </section>

      {/* Timestamped Stitching History */}
      <section className="space-y-3 pt-1">
        <h2 className="text-sm font-black uppercase tracking-wider text-[#6B1D2F]">
          {t.poorna.historyTitle}
        </h2>

        {historyLoading ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 rounded-2xl border border-[#E2D9C8] skeleton-shimmer"
              />
            ))}
          </div>
        ) : groupedLogs.length === 0 ? (
          <EmptyState
            lang={lang}
            icon={<ClipboardCheck className="h-7 w-7 text-[#6B1D2F]" />}
            titleEn={t.poorna.emptyHistory}
            titleTe="ఇంకా ఎలాంటి లెక్కలు లేవు"
            subtitleEn={t.poorna.emptyHistorySub}
            subtitleTe={t.poorna.emptyHistorySub}
          />
        ) : (
          <div className="space-y-4">
            {groupedLogs.map((group) => (
              <div key={group.dateKey} className="space-y-2">
                <div className="px-1 text-xs font-black uppercase tracking-wider text-[#1E1B4B]/65">
                  {formatIstDateHeading(
                    group.dateKey,
                    t.poorna.todayDateLabel,
                    t.poorna.yesterdayDateLabel
                  )}
                </div>

                <div className="space-y-2">
                  {group.items.map((entry) => {
                    const isGiven = entry.entry_type === "given";
                    const liningAbs = Math.abs(entry.lining_count);
                    const sadhaAbs = Math.abs(entry.sadha_count);
                    const totalAbs = liningAbs + sadhaAbs;

                    return (
                      <div
                        key={entry.id}
                        className={`rounded-2xl border p-3.5 ${
                          isGiven
                            ? "border-[#E2D9C8] bg-[#FFFDF9] shadow-[0_1px_2px_rgba(30,27,75,0.03)]"
                            : "border-[#D97706]/40 bg-[#FEF3C7]/35"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                                isGiven
                                  ? "bg-[#6B1D2F] text-[#FAF7F0]"
                                  : "bg-[#FEF3C7] text-[#B45309] border border-[#D97706]/30"
                              }`}
                            >
                              {isGiven ? (
                                <ArrowUpRight className="h-4 w-4" />
                              ) : (
                                <ArrowDownLeft className="h-4 w-4" />
                              )}
                            </span>

                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
                                    isGiven
                                      ? "bg-[#6B1D2F]/10 text-[#6B1D2F]"
                                      : "bg-[#FEF3C7] text-[#B45309]"
                                  }`}
                                >
                                  {isGiven
                                    ? t.poorna.givenBadge
                                    : t.poorna.settledBadge}
                                </span>
                                <span className="rounded-md bg-[#F3EDE0] px-2 py-0.5 text-[11px] font-bold text-[#1E1B4B]">
                                  {entry.worker_name}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                                {liningAbs > 0 && (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-black ${
                                      isGiven
                                        ? "bg-[#6B1D2F] text-[#FAF7F0]"
                                        : "bg-[#FEF3C7] text-[#92400E] border border-[#D97706]/30"
                                    }`}
                                  >
                                    {isGiven ? `+${liningAbs}` : `-${liningAbs}`}{" "}
                                    {t.poorna.lining}
                                  </span>
                                )}
                                {sadhaAbs > 0 && (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-black ${
                                      isGiven
                                        ? "bg-[#1E1B4B] text-[#FAF7F0]"
                                        : "bg-[#FEF3C7] text-[#92400E] border border-[#D97706]/30"
                                    }`}
                                  >
                                    {isGiven ? `+${sadhaAbs}` : `-${sadhaAbs}`}{" "}
                                    {t.poorna.sadha}
                                  </span>
                                )}
                              </div>

                              <div className="text-xs font-bold text-[#1E1B4B]/75 tabular-nums">
                                {totalAbs} {blouseWord(totalAbs)} •{" "}
                                {isGiven
                                  ? t.poorna.givenSummaryTag
                                  : t.poorna.settledSummaryTag}
                              </div>
                            </div>
                          </div>

                          <span className="shrink-0 text-xs font-bold text-[#1E1B4B]/55 tabular-nums">
                            {formatIstTime(entry.recorded_at)}
                          </span>
                        </div>

                        {entry.note && (
                          <div className="mt-2 pt-2 register-stitch flex items-center gap-1.5 text-xs font-medium text-[#1E1B4B]/75">
                            <Scissors className="h-3.5 w-3.5 shrink-0 text-[#6B1D2F]/60" />
                            <span>{entry.note}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {hasNextPage && (
              <button
                type="button"
                disabled={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
                className="register-card min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl font-extrabold text-[#6B1D2F] active:scale-95 disabled:opacity-60"
              >
                {isFetchingNextPage && (
                  <Loader2 className="h-5 w-5 animate-spin" />
                )}
                <span>{t.poorna.loadMore}</span>
              </button>
            )}
          </div>
        )}
      </section>

      <PoornaSettleModal
        open={settleModalOpen}
        onClose={() => setSettleModalOpen(false)}
        summary={currentSummary}
        onSettled={() => {
          setFeedback({ type: "success", text: t.poorna.settledSuccess });
        }}
      />
    </div>
  );
}
