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
    <div className="rounded-3xl border-2 border-dashed border-[#E7E0D2] bg-white/75 px-5 py-10 text-center space-y-3.5">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF7F0] border border-[#E7E0D2] text-[#6B1D2F]">
        {icon}
      </div>

      <div className="space-y-1">
        <h3 className="text-lg font-extrabold text-[#1E1B4B]">{primaryTitle}</h3>
        <p className="text-sm font-bold text-[#6B1D2F]/85">{secondaryTitle}</p>
        {subtitle && (
          <p className="text-xs font-medium text-[#1E1B4B]/65 pt-0.5">
            {subtitle}
          </p>
        )}
      </div>

      {actionLabel && actionHref && (
        <div className="pt-1">
          <Link
            href={actionHref}
            className="min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] px-5 font-extrabold text-[#1E1B4B] shadow-xs active:scale-95 transition"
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
            className="min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] px-5 font-extrabold text-[#1E1B4B] shadow-xs active:scale-95 transition"
          >
            {actionIcon}
            <span>{actionLabel}</span>
          </button>
        </div>
      )}
    </div>
  );
}
