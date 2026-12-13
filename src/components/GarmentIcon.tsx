"use client";

import React from "react";
import type { GarmentType } from "@/config/garmentTemplates";
import type { TargetGroup } from "@/lib/supabase/types";

export function GarmentIcon({
  type,
  className = "h-6 w-6",
}: {
  type: GarmentType | string;
  className?: string;
}) {
  switch (type) {
    case "blouse":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M6 4l3 2a3 3 0 006 0l3-2 3 4-3 3v7H6v-7L3 8l3-4z" />
          <path d="M9 6c1 2.2 5 2.2 6 0" />
        </svg>
      );
    case "kurta":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M8 3l4 3 4-3 4 4-2.5 3.5L17 21H7l-.5-10.5L4 7l4-4z" />
          <line x1="12" y1="6" x2="12" y2="12" />
        </svg>
      );
    case "frock":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M9 3l3 2 3-2 2 4-2 3 4 11H5l4-11-2-3 2-4z" />
          <line x1="9" y1="10" x2="15" y2="10" />
        </svg>
      );
    case "shirt":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M8 3l2 3h4l2-3 4 3-2 4-2-.5V20H8V9.5L6 10 4 6l4-3z" />
          <line x1="12" y1="6" x2="12" y2="20" />
        </svg>
      );
    case "pant":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M7 3h10l1 18h-4.5L12 11l-1.5 10H6L7 3z" />
          <line x1="7" y1="6.5" x2="17" y2="6.5" />
        </svg>
      );
    case "lehenga":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M8 4h8l-1 4H9L8 4z" />
          <path d="M9 8h6l5 13H4L9 8z" />
        </svg>
      );
    case "top":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M7 4l5 2 5-2 3 4-3 2v9H7v-9L4 8l3-4z" />
        </svg>
      );
    case "half_saree":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M9 3l6 2-1 5 5 11H5l4-11V3z" />
          <path d="M9 5l6 7" />
        </svg>
      );
    case "jacket":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M8 3l4 3 4-3 4 4-2 4v9H6v-9L4 7l4-4z" />
          <line x1="12" y1="6" x2="12" y2="20" />
          <path d="M9 6l3 4 3-4" />
        </svg>
      );
    case "churidar":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M7 3h10l-.8 9-1.2 9h-2.2L12 12l-.8 9H9l-1.2-9L7 3z" />
          <line x1="8" y1="16" x2="10.8" y2="16" />
          <line x1="13.2" y1="16" x2="16" y2="16" />
        </svg>
      );
    case "saree":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <path d="M6 4h11l1 16H5L6 4z" />
          <path d="M6 4l11 9" />
          <line x1="5.5" y1="17" x2="17.5" y2="17" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
          <circle cx="6" cy="6" r="3" />
          <circle cx="6" cy="18" r="3" />
          <line x1="20" y1="4" x2="8.12" y2="15.88" />
          <line x1="14.47" y1="14.48" x2="20" y2="20" />
        </svg>
      );
  }
}

export function TargetGroupIcon({
  group,
  className = "h-6 w-6",
}: {
  group: TargetGroup;
  className?: string;
}) {
  if (group === "women") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
        <circle cx="12" cy="5" r="2.5" />
        <path d="M9 10h6l2.5 8h-3v3h-5v-3h-3L9 10z" />
      </svg>
    );
  }
  if (group === "men") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
        <circle cx="12" cy="5" r="2.5" />
        <path d="M8 10h8v6h-2v5h-4v-5H8v-6z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="7" r="2.2" />
      <path d="M9 11.5h6l1.5 5.5H14v3h-4v-3H7.5L9 11.5z" />
    </svg>
  );
}
