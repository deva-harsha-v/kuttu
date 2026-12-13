"use client";

import React from "react";

export function OrderCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading orders">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border-2 border-[#E7E0D2] bg-white p-3.5 space-y-3"
        >
          <div className="flex items-start gap-3">
            <div className="h-18 w-18 shrink-0 rounded-xl border border-[#E7E0D2] skeleton-shimmer" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="h-5 w-28 rounded-lg skeleton-shimmer" />
                <div className="h-4 w-20 rounded-md skeleton-shimmer" />
              </div>
              <div className="h-6 w-3/4 rounded-lg skeleton-shimmer" />
              <div className="flex items-center justify-between gap-2">
                <div className="h-5 w-32 rounded-md skeleton-shimmer" />
                <div className="h-5 w-20 rounded-md skeleton-shimmer" />
              </div>
            </div>
          </div>
          <div className="h-14 w-full rounded-xl skeleton-shimmer" />
        </div>
      ))}
    </div>
  );
}

export function CustomerRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="Loading customers">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="min-h-[68px] flex items-center gap-3 rounded-2xl border-2 border-[#E7E0D2] bg-white px-3.5 py-3"
        >
          <div className="h-12 w-12 shrink-0 rounded-full border border-[#E7E0D2] skeleton-shimmer" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-5 w-1/2 rounded-md skeleton-shimmer" />
            <div className="h-4 w-36 rounded-md skeleton-shimmer" />
          </div>
        </div>
      ))}
    </div>
  );
}
