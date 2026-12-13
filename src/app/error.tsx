"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import * as Sentry from "@sentry/nextjs";
import { AlertTriangle, CalendarCheck, RotateCcw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
      Sentry.captureException(error);
    }
  }, [error]);

  return (
    <div className="min-h-dvh register-paper flex flex-col items-center justify-center px-5 py-10 text-center">
      <div className="w-full max-w-md rounded-3xl border-2 border-[#E7E0D2] bg-white p-6 shadow-sm space-y-5">
        <div className="mx-auto flex h-18 w-18 items-center justify-center rounded-2xl bg-[#FEE2E2] text-[#DC2626]">
          <AlertTriangle className="h-9 w-9" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-black text-[#1E1B4B]">
            Something went wrong
          </h1>
          <p className="text-lg font-extrabold text-[#6B1D2F]">
            ఏదో పొరపాటు జరిగింది
          </p>
          <p className="text-sm font-medium text-[#1E1B4B]/70 pt-1">
            Your saved orders and offline queue are safe. Try reloading this
            screen.
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] px-5 text-base font-black text-[#1E1B4B] shadow-xs active:scale-95 transition"
          >
            <RotateCcw className="h-5 w-5 shrink-0" />
            <span>Try Again (మళ్ళీ ప్రయత్నించండి)</span>
          </button>

          <Link
            href="/today"
            className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] px-5 text-base font-extrabold text-[#6B1D2F]"
          >
            <CalendarCheck className="h-5 w-5 shrink-0" />
            <span>Go to Today (ఈరోజు)</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
