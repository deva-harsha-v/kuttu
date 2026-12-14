"use client";

import React from "react";
import Link from "next/link";

interface EmptyStateProps {
  icon: React.ReactNode;
  titleEn: string;
  titleTe: string;
  subtitleEn?: string;
  subtitleTe?: string;
  lang: "en" | "te";
  actionLabel?: string;
  actionIcon?: React.ReactNode;
  actionHref?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  titleEn,
  titleTe,
  subtitleEn,
  subtitleTe,
  lang,
  actionLabel,
  actionIcon,
  actionHref,
  onAction,
}: EmptyStateProps) {
  const primaryTitle = lang === "te" ? titleTe : titleEn;
  const secondaryTitle = lang === "te" ? titleEn : titleTe;
  const subtitle = lang === "te" ? subtitleTe : subtitleEn;

  return (
    <div className="rounded-3xl border border-dashed border-[#D8CEBB] bg-[#FFFDF9]/90 px-5 py-9 text-center space-y-3 shadow-[0_1px_2px_rgba(30,27,75,0.03)]">
      <div className="mx-auto flex h-13 w-13 items-center justify-center rounded-2xl bg-[#FAF7F0] border border-[#E2D9C8] text-[#6B1D2F]">
        {icon}
      </div>

      <div className="space-y-1">
        <h3 className="text-base font-extrabold text-[#1E1B4B]">{primaryTitle}</h3>
        <p className="text-xs font-bold text-[#6B1D2F]/80">{secondaryTitle}</p>
        {subtitle && (
          <p className="text-xs font-medium text-[#1E1B4B]/60 pt-0.5 max-w-xs mx-auto">
            {subtitle}
          </p>
        )}
      </div>

      {actionLabel && actionHref && (
        <div className="pt-1">
          <Link
            href={actionHref}
            className="min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] px-5 font-extrabold text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] border border-[#CA8A04]/70 active:translate-y-0.5 active:shadow-none transition"
          >
            {actionIcon}
            <span>{actionLabel}</span>
          </Link>
        </div>
      )}

      {actionLabel && onAction && !actionHref && (
        <div className="pt-1">
          <button
            type="button"
            onClick={onAction}
            className="min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] px-5 font-extrabold text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] border border-[#CA8A04]/70 active:translate-y-0.5 active:shadow-none transition"
          >
            {actionIcon}
            <span>{actionLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
}
