"use client";

import React, { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Lock, Delete } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n/I18nProvider";

export const PIN_STORAGE_KEY = "kuttu_device_pin";
export const PIN_UNLOCKED_SESSION_KEY = "kuttu_pin_unlocked";
const PIN_EVENT = "kuttu:pin-change";

function subscribePin(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(PIN_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(PIN_EVENT, callback);
  };
}

function getLockedSnapshot(): boolean {
  try {
    const savedPin = window.localStorage.getItem(PIN_STORAGE_KEY);
    const isUnlocked =
      window.sessionStorage.getItem(PIN_UNLOCKED_SESSION_KEY) === "1";
    return Boolean(savedPin && /^\d{4}$/.test(savedPin) && !isUnlocked);
  } catch {
    return false;
  }
}

function getServerLockedSnapshot(): boolean {
  return false;
}

const emptySubscribe = () => () => {};

export function PinLockGate({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const router = useRouter();
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const locked = useSyncExternalStore(
    subscribePin,
    getLockedSnapshot,
    getServerLockedSnapshot
  );
  const [entered, setEntered] = useState("");
  const [error, setError] = useState(false);

  const handleDigit = (digit: string) => {
    if (entered.length >= 4) return;
    const next = entered + digit;
    setEntered(next);
    setError(false);

    if (next.length === 4) {
      const savedPin = window.localStorage.getItem(PIN_STORAGE_KEY);
      if (next === savedPin) {
        window.sessionStorage.setItem(PIN_UNLOCKED_SESSION_KEY, "1");
        window.dispatchEvent(new CustomEvent(PIN_EVENT));
        setEntered("");
      } else {
        setError(true);
        setTimeout(() => {
          setEntered("");
        }, 450);
      }
    }
  };

  const handleBackspace = () => {
    setError(false);
    setEntered((prev) => prev.slice(0, -1));
  };

  const handleForgotPin = async () => {
    try {
      window.localStorage.removeItem(PIN_STORAGE_KEY);
      window.sessionStorage.removeItem(PIN_UNLOCKED_SESSION_KEY);
      window.dispatchEvent(new CustomEvent(PIN_EVENT));
      const supabase = createClient();
      await supabase.auth.signOut();
    } finally {
      router.replace("/login");
    }
  };

  if (!hydrated) {
    return (
      <div className="min-h-dvh bg-[#FAF7F0] flex items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#6B1D2F] border-t-transparent" />
      </div>
    );
  }

  if (!locked) {
    return <>{children}</>;
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#FAF7F0] px-6 py-10">
      <div className="flex flex-col items-center text-center mt-4">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#6B1D2F] text-[#FAF7F0] shadow-md">
          <Lock className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-[#1E1B4B]">
          {t.auth.pinTitle}
        </h1>
        <p className="mt-1 text-sm text-[#1E1B4B]/70">{t.auth.pinSubtitle}</p>

        <div className="mt-8 flex gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-5 w-5 rounded-full border-2 transition-all ${
                error
                  ? "border-[#DC2626] bg-[#DC2626]"
                  : idx < entered.length
                  ? "border-[#6B1D2F] bg-[#6B1D2F] scale-110"
                  : "border-[#1E1B4B]/30 bg-transparent"
              }`}
            />
          ))}
        </div>

        {error && (
          <p className="mt-4 text-sm font-semibold text-[#DC2626]">
            {t.auth.wrongPin}
          </p>
        )}
      </div>

      <div className="w-full max-w-xs grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => handleDigit(d)}
            className="min-h-[60px] rounded-2xl border-2 border-[#E7E0D2] bg-white text-2xl font-bold text-[#1E1B4B] tabular-nums shadow-sm active:bg-[#EAB308] active:scale-95 transition"
          >
            {d}
          </button>
        ))}
        <div />
        <button
          type="button"
          onClick={() => handleDigit("0")}
          className="min-h-[60px] rounded-2xl border-2 border-[#E7E0D2] bg-white text-2xl font-bold text-[#1E1B4B] tabular-nums shadow-sm active:bg-[#EAB308] active:scale-95 transition"
        >
          0
        </button>
        <button
          type="button"
          onClick={handleBackspace}
          aria-label="Backspace"
          className="min-h-[60px] flex items-center justify-center rounded-2xl border-2 border-[#E7E0D2] bg-[#F3EDE0] text-[#1E1B4B] active:scale-95 transition"
        >
          <Delete className="h-6 w-6" />
        </button>
      </div>

      <button
        type="button"
        onClick={handleForgotPin}
        className="min-h-[56px] px-4 text-sm font-semibold text-[#6B1D2F] underline underline-offset-4"
      >
        {t.auth.forgotPin}
      </button>
    </div>
  );
}
