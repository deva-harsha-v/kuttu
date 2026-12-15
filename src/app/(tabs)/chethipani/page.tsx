"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  HandCoins,
  IndianRupee,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Send,
} from "lucide-react";
import type { InfiniteData } from "@tanstack/react-query";
import { createClient, formatSupabaseError } from "@/lib/supabase/client";
import type {
  ChethipaniLog,
  ChethipaniSummary,
} from "@/lib/supabase/types";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { ChethipaniSettleModal } from "@/components/ChethipaniSettleModal";
import { EmptyState } from "@/components/EmptyState";

const RATE_STORAGE_KEY = "kuttu_chethipani_rate";
const RATE_EVENT = "kuttu:chethipani-rate";
const PAGE_SIZE = 25;

function subscribeRate(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(RATE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(RATE_EVENT, callback);
  };
}

function getRateSnapshot(): string {
  try {
    const val = window.localStorage.getItem(RATE_STORAGE_KEY);
    if (val && Number(val) > 0) return val;
  } catch {
    // ignore storage errors
  }
  return "20";
}

function getServerRateSnapshot(): string {
  return "20";
}

function getIstDateKey(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}

function formatIstDateHeading(dateKey: string, lang: "en" | "te"): string {
  const todayKey = getIstDateKey(new Date().toISOString());
  const yestDate = new Date(Date.now() - 86400000).toISOString();
  const yestKey = getIstDateKey(yestDate);

  if (dateKey === todayKey) {
    return lang === "te" ? "ఈరోజు (Today)" : "Today";
  }
  if (dateKey === yestKey) {
    return lang === "te" ? "నిన్న (Yesterday)" : "Yesterday";
  }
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
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export default function ChethipaniPage() {
  const { lang, setLang, t } = useI18n();
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);

  const savedRateText = useSyncExternalStore(
    subscribeRate,
    getRateSnapshot,
    getServerRateSnapshot
  );
  const [editingRateText, setEditingRateText] = useState<string | null>(null);
  const rateText = editingRateText ?? savedRateText;
  const activeRate = Math.max(0, Number(rateText || 0));

  const [countText, setCountText] = useState("1");
  const [workerName, setWorkerName] = useState("");
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [settleModalOpen, setSettleModalOpen] = useState(false);

  const parsedCount = Math.max(0, Math.floor(Number(countText || 0)));
  const calculatedTotal =
    parsedCount > 0 && activeRate > 0
      ? Math.round(parsedCount * activeRate * 100) / 100
      : 0;

  const updatePersistedRate = (raw: string) => {
    setEditingRateText(raw);
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) {
      try {
        window.localStorage.setItem(RATE_STORAGE_KEY, String(num));
        window.dispatchEvent(new CustomEvent(RATE_EVENT));
      } catch {
        // ignore storage errors
      }
    }
  };

  // Summary Query
  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryIsError,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery<ChethipaniSummary>({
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

  // Paginated History Query
  const {
    data: historyPages,
    isLoading: historyLoading,
    isError: historyIsError,
    error: historyError,
    refetch: refetchHistory,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<ChethipaniLog[]>({
    queryKey: ["chethipani_logs"],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const from = Number(pageParam) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, error } = await supabase
        .from("chethipani_logs")
        .select("*")
        .order("recorded_at", { ascending: false })
        .range(from, to);
      if (error) throw error;
      return (data || []) as ChethipaniLog[];
    },
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === PAGE_SIZE ? allPages.length : undefined,
  });

  const allLogs = useMemo(
    () => historyPages?.pages.flat() ?? [],
    [historyPages]
  );

  const groupedLogs = useMemo(() => {
    const groups: { dateKey: string; items: ChethipaniLog[] }[] = [];
    const map = new Map<string, ChethipaniLog[]>();
    for (const row of allLogs) {
      const key = getIstDateKey(row.recorded_at);
      const list = map.get(key);
      if (list) {
        list.push(row);
      } else {
        const next = [row];
        map.set(key, next);
        groups.push({ dateKey: key, items: next });
      }
    }
    return groups;
  }, [allLogs]);

  const sendMutation = useMutation({
    mutationFn: async () => {
      if (!Number.isInteger(parsedCount) || parsedCount <= 0) {
        throw new Error(t.chethipani.invalidCount);
      }
      if (!Number.isFinite(activeRate) || activeRate <= 0) {
        throw new Error(t.chethipani.invalidRate);
      }

      const { data, error } = await supabase.rpc("send_chethipani", {
        p_blouse_count: parsedCount,
        p_rate_per_blouse: activeRate,
        p_worker_name: workerName.trim() || null,
        p_note: note.trim() || null,
      });
      if (error) throw new Error(error.message);
      return data as ChethipaniLog;
    },
    onMutate: async () => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey: ["chethipani_summary"] });
      const prevSummary = queryClient.getQueryData<ChethipaniSummary>([
        "chethipani_summary",
      ]);

      if (prevSummary && parsedCount > 0 && activeRate > 0) {
        const deltaAmt = Math.round(parsedCount * activeRate * 100) / 100;
        queryClient.setQueryData<ChethipaniSummary>(["chethipani_summary"], {
          today_sent_blouses:
            Number(prevSummary.today_sent_blouses) + parsedCount,
          today_sent_amount:
            Number(prevSummary.today_sent_amount) + deltaAmt,
          outstanding_blouses:
            Number(prevSummary.outstanding_blouses) + parsedCount,
          outstanding_amount:
            Number(prevSummary.outstanding_amount) + deltaAmt,
        });
      }
      return { prevSummary };
    },
    onError: (err, _vars, context) => {
      if (context?.prevSummary) {
        queryClient.setQueryData(["chethipani_summary"], context.prevSummary);
      }
      setFeedback({
        type: "error",
        text: formatSupabaseError(err, t.common.error),
      });
    },
    onSuccess: async (insertedRow) => {
      setCountText("1");
      setWorkerName("");
      setNote("");
      setFeedback({
        type: "success",
        text: t.chethipani.sentSuccess,
      });

      if (insertedRow) {
        queryClient.setQueryData<InfiniteData<ChethipaniLog[]>>(
          ["chethipani_logs"],
          (curr) => {
            if (!curr) {
              return { pages: [[insertedRow]], pageParams: [0] };
            }
            const already = curr.pages.some((p) =>
              p.some((r) => r.id === insertedRow.id)
            );
            if (already) return curr;
            const firstPage = [insertedRow, ...(curr.pages[0] || [])];
            return {
              ...curr,
              pages: [firstPage, ...curr.pages.slice(1)],
            };
          }
        );

        queryClient.setQueryData<ChethipaniSummary>(
          ["chethipani_summary"],
          (curr) => {
            const base = curr ?? {
              today_sent_blouses: 0,
              today_sent_amount: 0,
              outstanding_blouses: 0,
              outstanding_amount: 0,
            };
            if (curr) return curr; // already updated optimistically in onMutate
            return {
              today_sent_blouses:
                Number(base.today_sent_blouses) + insertedRow.blouse_count,
              today_sent_amount:
                Number(base.today_sent_amount) + Number(insertedRow.amount),
              outstanding_blouses:
                Number(base.outstanding_blouses) + insertedRow.blouse_count,
              outstanding_amount:
                Number(base.outstanding_amount) + Number(insertedRow.amount),
            };
          }
        );
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chethipani_summary"] }),
        queryClient.invalidateQueries({ queryKey: ["chethipani_logs"] }),
      ]);
    },
  });

  const currentSummary: ChethipaniSummary = summary ?? {
    today_sent_blouses: 0,
    today_sent_amount: 0,
    outstanding_blouses: 0,
    outstanding_amount: 0,
  };

  const blouseWord = (count: number) =>
    Math.abs(count) === 1
      ? t.chethipani.blouseSingular
      : t.chethipani.blousePlural;

  return (
    <div className="px-4 pt-4 pb-8 space-y-4">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/today"
            aria-label="Back to Today"
            className="min-h-[48px] min-w-[48px] shrink-0 flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B] shadow-2xs"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-black tracking-tight text-[#6B1D2F]">
              {t.chethipani.title}
            </h1>
            <p className="truncate text-xs font-semibold text-[#1E1B4B]/65">
              {t.chethipani.subtitle}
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

      {/* Query Error Banner */}
      {(summaryIsError || historyIsError) && (
        <div className="rounded-2xl border-2 border-[#DC2626]/40 bg-[#FEE2E2] p-3.5 text-xs font-bold text-[#B91C1C] space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <div>
                {(summaryError instanceof Error && summaryError.message) ||
                  (historyError instanceof Error && historyError.message) ||
                  t.common.error}
              </div>
              <div className="mt-0.5 font-semibold opacity-85">
                Ensure 0003_chethipani_and_calendar.sql &amp;
                0004_chethipani_permissions_fix.sql are applied in Supabase SQL
                Editor.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void refetchSummary();
              void refetchHistory();
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#6B1D2F] px-3 text-xs font-extrabold text-[#FAF7F0]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t.calendar.retry}</span>
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Today's Sent Card */}
        <div className="register-card overflow-hidden rounded-2xl">
          <div className="h-1 bg-[#EAB308]" />
          <div className="p-4 space-y-1">
            <span className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
              {t.chethipani.todaySent}
            </span>
            {summaryLoading ? (
              <div className="h-8 w-40 rounded-lg skeleton-shimmer" />
            ) : (
              <div className="text-2xl font-black text-[#1E1B4B] tabular-nums">
                {currentSummary.today_sent_blouses}{" "}
                {blouseWord(currentSummary.today_sent_blouses)} · ₹
                {Number(currentSummary.today_sent_amount).toLocaleString("en-IN")}
              </div>
            )}
          </div>
        </div>

        {/* Outstanding Balance Card */}
        <div className="rounded-2xl border border-[#521423] bg-[#6B1D2F] p-4 text-[#FAF7F0] shadow-sm space-y-2.5">
          <div>
            <span className="text-xs font-black uppercase tracking-wider text-[#EAB308]">
              {t.chethipani.outstandingBalance}
            </span>
            {summaryLoading ? (
              <div className="mt-1 h-8 w-44 rounded-lg bg-white/20" />
            ) : (
              <div className="mt-0.5 text-2xl font-black tabular-nums">
                {currentSummary.outstanding_blouses}{" "}
                {blouseWord(currentSummary.outstanding_blouses)} · ₹
                {Number(currentSummary.outstanding_amount).toLocaleString(
                  "en-IN"
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSettleModalOpen(true)}
            className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-xl bg-[#FAF7F0] px-3 text-sm font-black text-[#6B1D2F] shadow-xs active:scale-95 transition"
          >
            <HandCoins className="h-5 w-5 shrink-0" />
            <span>{t.chethipani.paySettleWorker}</span>
          </button>
        </div>
      </div>

      {/* Editable Default Rate */}
      <section className="register-card rounded-2xl p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor="chethipani-rate"
            className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]"
          >
            {t.chethipani.rateLabel}
          </label>
          <div className="relative w-32 shrink-0">
            <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#1E1B4B]/60" />
            <input
              id="chethipani-rate"
              type="number"
              inputMode="decimal"
              min={1}
              value={rateText}
              onChange={(e) => updatePersistedRate(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] pl-8 pr-3 text-right text-lg font-black tabular-nums text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
            />
          </div>
        </div>
        <p className="text-[11px] font-semibold text-[#1E1B4B]/60">
          {t.chethipani.rateAppliesNote}
        </p>
      </section>

      {/* Send Blouses Entry Section */}
      <section className="register-card rounded-3xl p-4 space-y-3.5">
        <h2 className="text-base font-black text-[#6B1D2F]">
          {t.chethipani.sendSectionTitle}
        </h2>

        {/* Stepper: Minus, Input, Plus */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setCountText(String(Math.max(1, (parsedCount || 1) - 1)))
            }
            aria-label="Decrease blouse count"
            className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] text-[#1E1B4B] active:scale-95"
          >
            <Minus className="h-5 w-5" />
          </button>

          <input
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={countText}
            onChange={(e) => {
              setCountText(e.target.value.replace(/\D/g, ""));
              if (feedback) setFeedback(null);
            }}
            aria-label={t.chethipani.quantityLabel}
            className="min-h-[56px] flex-1 min-w-0 rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] px-3 text-center text-3xl font-black tabular-nums text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
          />

          <button
            type="button"
            onClick={() => setCountText(String((parsedCount || 0) + 1))}
            aria-label="Increase blouse count"
            className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] text-[#1E1B4B] active:scale-95"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        {/* Quick-Add Chips */}
        <div className="grid grid-cols-5 gap-1.5">
          {[1, 2, 3, 5, 10].map((inc) => (
            <button
              key={inc}
              type="button"
              onClick={() => setCountText(String((parsedCount || 0) + inc))}
              className="min-h-[48px] rounded-xl border border-[#CA8A04]/45 bg-[#EAB308]/15 text-sm font-black tabular-nums text-[#1E1B4B] active:bg-[#EAB308]"
            >
              +{inc}
            </button>
          ))}
        </div>

        {/* Optional Worker Name & Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={workerName}
            onChange={(e) => setWorkerName(e.target.value)}
            placeholder={t.chethipani.workerNamePlaceholder}
            className="min-h-[56px] w-full rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] px-3.5 text-sm font-bold text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.chethipani.notePlaceholder}
            className="min-h-[56px] w-full rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] px-3.5 text-sm font-medium text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
          />
        </div>

        {/* Calculated Total Strip */}
        <div className="register-stitch pt-3">
          <div className="flex items-center justify-between rounded-2xl bg-[#FAF7F0] border border-[#E2D9C8] px-4 py-3 text-sm font-extrabold">
            <span className="text-[#1E1B4B]/75 tabular-nums">
              {parsedCount} × ₹{activeRate}
            </span>
            <span className="text-xl font-black text-[#6B1D2F] tabular-nums">
              {t.chethipani.calculatedTotal}: ₹
              {calculatedTotal.toLocaleString("en-IN")}
            </span>
          </div>
        </div>

        {/* Primary Send Blouses CTA */}
        <button
          type="button"
          disabled={sendMutation.isPending}
          onClick={() => sendMutation.mutate()}
          className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] border border-[#CA8A04]/70 px-4 text-base font-black text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] active:translate-y-0.5 active:shadow-none transition disabled:opacity-60"
        >
          {sendMutation.isPending ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Send className="h-5 w-5" />
          )}
          <span>
            {sendMutation.isPending
              ? t.chethipani.sending
              : t.chethipani.sendBlouses}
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
            {feedback.type === "success" && (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </p>
        )}
      </section>

      {/* Timestamped Handwork History */}
      <section className="space-y-3 pt-1">
        <h2 className="text-sm font-black uppercase tracking-wider text-[#6B1D2F]">
          {t.chethipani.historyTitle}
        </h2>

        {historyLoading ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 rounded-2xl border-2 border-[#E7E0D2] skeleton-shimmer"
              />
            ))}
          </div>
        ) : groupedLogs.length === 0 ? (
          <EmptyState
            lang={lang}
            icon={<HandCoins className="h-7 w-7 text-[#6B1D2F]" />}
            titleEn={t.chethipani.emptyHistory}
            titleTe="ఇంకా చేతిపని ఎంట్రీలు నమోదు చేయలేదు."
          />
        ) : (
          <div className="space-y-4">
            {groupedLogs.map((group) => (
              <div key={group.dateKey} className="space-y-2">
                <div className="text-xs font-black uppercase tracking-wider text-[#1E1B4B]/65 px-1">
                  {formatIstDateHeading(group.dateKey, lang)}
                </div>

                <div className="space-y-2">
                  {group.items.map((entry) => {
                    const isSent = entry.entry_type === "sent";
                    const absCount = Math.abs(entry.blouse_count);
                    const absAmt = Math.abs(Number(entry.amount));
                    const isAmountOnly = !isSent && entry.blouse_count === 0;

                    return (
                      <div
                        key={entry.id}
                        className={`rounded-2xl border p-3.5 ${
                          isSent
                            ? "border-[#E2D9C8] bg-[#FFFDF9] shadow-[0_1px_2px_rgba(30,27,75,0.03)]"
                            : "border-[#16A34A]/40 bg-[#DCFCE7]/30"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                                isSent
                                  ? "bg-[#FEF3C7] text-[#B45309]"
                                  : "bg-[#DCFCE7] text-[#15803D]"
                              }`}
                            >
                              {isSent ? (
                                <ArrowUpRight className="h-4 w-4" />
                              ) : (
                                <ArrowDownLeft className="h-4 w-4" />
                              )}
                            </span>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`text-sm font-black tabular-nums ${
                                    isSent ? "text-[#1E1B4B]" : "text-[#15803D]"
                                  }`}
                                >
                                  {isSent
                                    ? `+${absCount} ${blouseWord(absCount)}`
                                    : isAmountOnly
                                    ? `₹${absAmt.toLocaleString("en-IN")} ${
                                        t.chethipani.paidTag
                                      }`
                                    : `-${absCount} ${blouseWord(absCount)}`}
                                </span>
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                                    isSent
                                      ? "bg-[#FEF3C7] text-[#B45309]"
                                      : "bg-[#DCFCE7] text-[#15803D]"
                                  }`}
                                >
                                  {isSent
                                    ? t.chethipani.sentBadge
                                    : t.chethipani.settledBadge}
                                </span>
                              </div>
                              <div className="text-xs font-bold text-[#1E1B4B]/70 tabular-nums">
                                {isAmountOnly ? (
                                  <span>{t.chethipani.amountOnlyPaid}</span>
                                ) : isSent ? (
                                  <span>
                                    {absCount} × ₹
                                    {Number(
                                      entry.rate_per_blouse
                                    ).toLocaleString("en-IN")}{" "}
                                    = ₹{absAmt.toLocaleString("en-IN")}
                                  </span>
                                ) : (
                                  <span>
                                    {absCount} × ₹
                                    {Number(
                                      entry.rate_per_blouse
                                    ).toLocaleString("en-IN")}{" "}
                                    = ₹{absAmt.toLocaleString("en-IN")}{" "}
                                    {t.chethipani.paidTag}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span className="text-xs font-bold text-[#1E1B4B]/55 tabular-nums shrink-0">
                            {formatIstTime(entry.recorded_at)}
                          </span>
                        </div>

                        {(entry.worker_name || entry.note) && (
                          <div className="mt-2 pt-2 border-t border-[#E7E0D2]/70 flex flex-wrap gap-2 text-xs text-[#1E1B4B]/75">
                            {entry.worker_name && (
                              <span className="rounded-md bg-[#FAF7F0] px-2 py-0.5 font-bold text-[#6B1D2F]">
                                {entry.worker_name}
                              </span>
                            )}
                            {entry.note && (
                              <span className="font-medium">{entry.note}</span>
                            )}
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
                className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-[#E7E0D2] bg-white font-extrabold text-[#6B1D2F] active:scale-95 disabled:opacity-60"
              >
                {isFetchingNextPage && (
                  <Loader2 className="h-5 w-5 animate-spin" />
                )}
                <span>{t.chethipani.loadMore}</span>
              </button>
            )}
          </div>
        )}
      </section>

      <ChethipaniSettleModal
        open={settleModalOpen}
        onClose={() => setSettleModalOpen(false)}
        summary={currentSummary}
        defaultRate={activeRate > 0 ? activeRate : 20}
        onSettled={() => {
          setFeedback({
            type: "success",
            text: t.chethipani.settledSuccess,
          });
        }}
      />
    </div>
  );
}
