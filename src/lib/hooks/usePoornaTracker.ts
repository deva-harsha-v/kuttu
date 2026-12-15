"use client";

import { useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { createClient, formatSupabaseError } from "@/lib/supabase/client";
import type {
  PoornaRpcResponse,
  PoornaStitchingLog,
  PoornaStitchingSummary,
} from "@/lib/supabase/types";

export const POORNA_SUMMARY_KEY = ["poorna_summary"] as const;
export const POORNA_LOGS_KEY = ["poorna_logs"] as const;
export const POORNA_PAGE_SIZE = 25;

export const EMPTY_POORNA_SUMMARY: PoornaStitchingSummary = {
  today_lining_count: 0,
  today_sadha_count: 0,
  today_total_count: 0,
  total_lining_count: 0,
  total_sadha_count: 0,
  grand_total_count: 0,
};

export function usePoornaSummary() {
  const supabase = useMemo(() => createClient(), []);

  return useQuery<PoornaStitchingSummary>({
    queryKey: POORNA_SUMMARY_KEY,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("poorna_stitching_summary")
        .select("*")
        .maybeSingle();
      if (error) throw error;
      return data ?? EMPTY_POORNA_SUMMARY;
    },
  });
}

export function usePoornaLogs() {
  const supabase = useMemo(() => createClient(), []);

  return useInfiniteQuery<PoornaStitchingLog[]>({
    queryKey: POORNA_LOGS_KEY,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const from = Number(pageParam) * POORNA_PAGE_SIZE;
      const to = from + POORNA_PAGE_SIZE - 1;
      const { data, error } = await supabase
        .from("poorna_stitching_logs")
        .select("*")
        .order("recorded_at", { ascending: false })
        .range(from, to);
      if (error) throw error;
      return (data || []) as PoornaStitchingLog[];
    },
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === POORNA_PAGE_SIZE ? allPages.length : undefined,
  });
}

function prependLogEntry(
  queryClient: ReturnType<typeof useQueryClient>,
  entry: PoornaStitchingLog
) {
  queryClient.setQueryData<InfiniteData<PoornaStitchingLog[]>>(
    POORNA_LOGS_KEY,
    (curr) => {
      if (!curr) {
        return { pages: [[entry]], pageParams: [0] };
      }
      const exists = curr.pages.some((p) => p.some((r) => r.id === entry.id));
      if (exists) return curr;
      const firstPage = [entry, ...(curr.pages[0] || [])];
      return {
        ...curr,
        pages: [firstPage, ...curr.pages.slice(1)],
      };
    }
  );
}

export function useGivePoornaMutation() {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      liningCount: number;
      sadhaCount: number;
      note?: string;
    }) => {
      const lining = Math.floor(params.liningCount);
      const sadha = Math.floor(params.sadhaCount);
      if (!Number.isInteger(lining) || !Number.isInteger(sadha)) {
        throw new Error("Invalid blouse count.");
      }
      if (lining < 0 || sadha < 0) {
        throw new Error("Counts cannot be negative.");
      }
      if (lining === 0 && sadha === 0) {
        throw new Error("Enter at least 1 Lining or Sadha blouse.");
      }

      const { data, error } = await supabase.rpc("give_poorna_blouses", {
        p_lining_count: lining,
        p_sadha_count: sadha,
        p_note: params.note?.trim() || null,
        p_worker_name: "Poorna",
      });
      if (error) throw new Error(error.message);
      return data as PoornaRpcResponse;
    },
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: POORNA_SUMMARY_KEY });
      const prevSummary =
        queryClient.getQueryData<PoornaStitchingSummary>(POORNA_SUMMARY_KEY);

      if (prevSummary) {
        const lining = Math.max(0, Math.floor(params.liningCount));
        const sadha = Math.max(0, Math.floor(params.sadhaCount));
        queryClient.setQueryData<PoornaStitchingSummary>(POORNA_SUMMARY_KEY, {
          today_lining_count: Number(prevSummary.today_lining_count) + lining,
          today_sadha_count: Number(prevSummary.today_sadha_count) + sadha,
          today_total_count:
            Number(prevSummary.today_total_count) + lining + sadha,
          total_lining_count: Number(prevSummary.total_lining_count) + lining,
          total_sadha_count: Number(prevSummary.total_sadha_count) + sadha,
          grand_total_count:
            Number(prevSummary.grand_total_count) + lining + sadha,
        });
      }
      return { prevSummary };
    },
    onError: (err, _vars, context) => {
      if (context?.prevSummary) {
        queryClient.setQueryData(POORNA_SUMMARY_KEY, context.prevSummary);
      }
      if (err instanceof Error) {
        err.message = formatSupabaseError(err, err.message);
      }
    },
    onSuccess: async (res) => {
      if (res?.summary) {
        queryClient.setQueryData<PoornaStitchingSummary>(
          POORNA_SUMMARY_KEY,
          res.summary
        );
      }
      if (res?.entry) {
        prependLogEntry(queryClient, res.entry);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: POORNA_SUMMARY_KEY }),
        queryClient.invalidateQueries({ queryKey: POORNA_LOGS_KEY }),
      ]);
    },
  });
}

export function useSettlePoornaMutation() {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      mode: "reset_all" | "minus_counts";
      liningCount?: number;
      sadhaCount?: number;
      note?: string;
    }) => {
      if (params.mode === "reset_all") {
        const { data, error } = await supabase.rpc("reset_poorna_counts", {
          p_note: params.note?.trim() || null,
        });
        if (error) throw new Error(error.message);
        return data as PoornaRpcResponse;
      }

      const lining = Math.floor(params.liningCount ?? 0);
      const sadha = Math.floor(params.sadhaCount ?? 0);
      if (lining < 0 || sadha < 0) {
        throw new Error("Deduction counts cannot be negative.");
      }
      if (lining === 0 && sadha === 0) {
        throw new Error("Enter at least 1 blouse count to subtract.");
      }

      const { data, error } = await supabase.rpc("settle_poorna_counts", {
        p_lining_count: lining,
        p_sadha_count: sadha,
        p_note: params.note?.trim() || null,
      });
      if (error) throw new Error(error.message);
      return data as PoornaRpcResponse;
    },
    onSuccess: async (res) => {
      if (res?.summary) {
        queryClient.setQueryData<PoornaStitchingSummary>(
          POORNA_SUMMARY_KEY,
          res.summary
        );
      }
      if (res?.entry) {
        prependLogEntry(queryClient, res.entry);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: POORNA_SUMMARY_KEY }),
        queryClient.invalidateQueries({ queryKey: POORNA_LOGS_KEY }),
      ]);
    },
  });
}
