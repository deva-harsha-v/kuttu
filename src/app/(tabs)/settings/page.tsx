"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronRight,
  Cloud,
  CloudOff,
  Fingerprint,
  HandCoins,
  Languages,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Scissors,
  ShieldCheck,
} from "lucide-react";
import { createClient, formatSupabaseError } from "@/lib/supabase/client";
import {
  listQueuedOrders,
  processOfflineQueue,
  type QueuedOrderRecord,
} from "@/lib/offlineQueue";
import {
  disableBiometricUnlock,
  isBiometricEnabled,
  isBiometricSupported,
  registerBiometricUnlock,
} from "@/lib/biometricLock";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useOnlineStatus } from "@/lib/useOnlineStatus";
import {
  PIN_STORAGE_KEY,
  PIN_UNLOCKED_SESSION_KEY,
} from "@/components/PinLockGate";

export default function SettingsPage() {
  const { lang, setLang, t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);

  const [pinInput, setPinInput] = useState("");
  const [hasPin, setHasPin] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      const existing = window.localStorage.getItem(PIN_STORAGE_KEY);
      return Boolean(existing && /^\d{4}$/.test(existing));
    } catch {
      return false;
    }
  });
  const [pinMessage, setPinMessage] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);
  const [biometricSupported, setBiometricSupported] = useState<boolean | null>(
    null
  );
  const [biometricEnabled, setBiometricEnabled] = useState<boolean>(() =>
    isBiometricEnabled()
  );
  const [biometricLoading, setBiometricLoading] = useState(false);

  useEffect(() => {
    let active = true;
    void isBiometricSupported().then((supported) => {
      if (active) setBiometricSupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  const online = useOnlineStatus();
  const [queued, setQueued] = useState<QueuedOrderRecord[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    const items = await listQueuedOrders();
    setQueued(items);
  }, []);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      void loadQueue();
    });
    const onQueue = () => void loadQueue();
    window.addEventListener("kuttu:queue-updated", onQueue);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("kuttu:queue-updated", onQueue);
    };
  }, [loadQueue]);

  const { data: accountInfo } = useQuery({
    queryKey: ["shop_account"],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;
      const { data: shop } = await supabase
        .from("shops")
        .select("name, next_order_number")
        .single();
      return {
        email: user.email || "",
        shopName: shop?.name || "Kuttu Boutique",
        nextOrderNumber: shop?.next_order_number ?? 101,
      };
    },
  });

  const handleSavePin = () => {
    const clean = pinInput.replace(/\D/g, "");
    if (!/^\d{4}$/.test(clean)) {
      setPinMessage({
        text:
          lang === "te"
            ? "సరిగ్గా 4 అంకెలు నమోదు చేయండి"
            : "Enter exactly 4 digits",
        isError: true,
      });
      return;
    }
    window.localStorage.setItem(PIN_STORAGE_KEY, clean);
    window.sessionStorage.setItem(PIN_UNLOCKED_SESSION_KEY, "1");
    setHasPin(true);
    setPinInput("");
    setPinMessage({ text: t.settings.pinSaved });
  };

  const handleRemovePin = () => {
    window.localStorage.removeItem(PIN_STORAGE_KEY);
    window.sessionStorage.removeItem(PIN_UNLOCKED_SESSION_KEY);
    disableBiometricUnlock();
    setBiometricEnabled(false);
    setHasPin(false);
    setPinMessage({ text: t.settings.pinRemoved });
  };

  const handleToggleBiometric = async () => {
    if (biometricLoading) return;

    if (biometricEnabled) {
      disableBiometricUnlock();
      setBiometricEnabled(false);
      setPinMessage({ text: t.settings.biometricDisabled });
      return;
    }

    if (!hasPin) {
      setPinMessage({
        text: t.settings.biometricPinRequired,
        isError: true,
      });
      return;
    }

    setBiometricLoading(true);
    setPinMessage({ text: t.settings.biometricRegistering });
    try {
      const label =
        accountInfo?.email || accountInfo?.shopName || "Kuttu Shop Owner";
      const ok = await registerBiometricUnlock(label);
      if (ok) {
        setBiometricEnabled(true);
        setPinMessage({ text: t.settings.biometricEnabled });
      } else {
        setBiometricEnabled(false);
        setPinMessage({ text: t.settings.biometricFailed, isError: true });
      }
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleLockNow = () => {
    if (!hasPin) return;
    window.sessionStorage.removeItem(PIN_UNLOCKED_SESSION_KEY);
    window.location.reload();
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await processOfflineQueue(supabase);
      await loadQueue();
      window.dispatchEvent(new CustomEvent("kuttu:queue-updated"));
      if (res.syncedOrders.length > 0) {
        await queryClient.invalidateQueries({ queryKey: ["dashboard_orders"] });
        await queryClient.invalidateQueries({ queryKey: ["orders"] });
        await queryClient.invalidateQueries({ queryKey: ["customers"] });
      }
      if (res.failedCount > 0) {
        setSyncMessage(
          formatSupabaseError(
            res.lastError,
            "Some items could not sync yet."
          )
        );
      } else {
        setSyncMessage(t.settings.noPending);
      }
    } catch (err) {
      setSyncMessage(formatSupabaseError(err, t.common.error));
    } finally {
      setSyncing(false);
    }
  };

  const handleSignOut = async () => {
    window.sessionStorage.removeItem(PIN_UNLOCKED_SESSION_KEY);
    disableBiometricUnlock();
    try {
      await supabase.auth.signOut();
    } catch {
      // Proceed to login even if offline when signing out
    } finally {
      router.replace("/login");
    }
  };

  return (
    <div className="px-4 pt-4 pb-8 space-y-4">
      <header className="border-b border-[#E2D9C8] pb-3">
        <h1 className="border-l-4 border-[#6B1D2F] pl-2.5 text-2xl font-black tracking-tight text-[#6B1D2F]">
          {t.settings.title}
        </h1>
      </header>

      {/* Language Toggle */}
      <section className="register-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
          <Languages className="h-4 w-4" />
          <span>{t.settings.language}</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setLang("en")}
            className={`min-h-[56px] rounded-2xl font-extrabold transition ${
              lang === "en"
                ? "border-2 border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0] shadow-xs"
                : "border border-[#E2D9C8] bg-[#FAF7F0] text-[#1E1B4B]"
            }`}
          >
            {t.settings.english}
          </button>
          <button
            type="button"
            onClick={() => setLang("te")}
            className={`min-h-[56px] rounded-2xl font-extrabold transition ${
              lang === "te"
                ? "border-2 border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0] shadow-xs"
                : "border border-[#E2D9C8] bg-[#FAF7F0] text-[#1E1B4B]"
            }`}
          >
            {t.settings.telugu}
          </button>
        </div>
      </section>

      {/* Offline Sync Queue */}
      <section className="register-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
            {online ? (
              <Cloud className="h-4 w-4 text-[#16A34A]" />
            ) : (
              <CloudOff className="h-4 w-4 text-[#D97706]" />
            )}
            <span>{t.settings.syncSection}</span>
          </div>

          <span
            className={`rounded-full px-3 py-1 text-xs font-extrabold ${
              online
                ? "bg-[#DCFCE7] text-[#15803D]"
                : "bg-[#FEF3C7] text-[#D97706]"
            }`}
          >
            {online ? t.settings.online : t.settings.offline}
          </span>
        </div>

        <p className="text-sm font-bold text-[#1E1B4B]/80">
          {queued.length === 0 ? (
            t.settings.noPending
          ) : (
            <span className="tabular-nums text-[#D97706]">
              {queued.length} {t.settings.pendingCount}
            </span>
          )}
        </p>

        {queued.length > 0 && (
          <div className="space-y-2">
            {queued.map((item) => {
              const summaryText =
                item.kind === "multi" && item.items
                  ? item.items.map((g) => g.garment_type).join(", ")
                  : item.payload?.p_garment_type || "order";
              const deliveryDate =
                item.kind === "multi"
                  ? item.delivery_date || ""
                  : item.payload?.p_delivery_date || "";
              const photoCount =
                item.kind === "multi" && item.items
                  ? item.items.reduce(
                      (acc, g) =>
                        acc +
                        g.photoBlobs.cloth.length +
                        g.photoBlobs.design.length +
                        g.photoBlobs.measurement_ref.length,
                      0
                    )
                  : item.blobs?.length || 0;

              return (
                <div
                  key={item.client_request_id}
                  className="rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] p-3 text-xs"
                >
                  <div className="font-extrabold text-[#1E1B4B]">
                    {item.customerName} • {summaryText}
                  </div>
                  <div className="mt-0.5 text-[#1E1B4B]/65 tabular-nums">
                    {deliveryDate} • {photoCount} photos
                  </div>
                  {item.lastError && (
                    <div className="mt-1 font-semibold text-[#DC2626]">
                      {item.lastError}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          disabled={!online || syncing}
          onClick={handleSyncNow}
          className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] border border-[#CA8A04]/70 px-4 font-extrabold text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] active:translate-y-0.5 active:shadow-none transition disabled:opacity-50"
        >
          <RefreshCw className={`h-5 w-5 ${syncing ? "animate-spin" : ""}`} />
          <span>{syncing ? t.settings.syncing : t.settings.syncNow}</span>
        </button>

        {syncMessage && (
          <p className="text-xs font-bold text-[#1E1B4B]/75">{syncMessage}</p>
        )}
      </section>

      {/* 4-Digit Device PIN */}
      <section className="register-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
          <ShieldCheck className="h-4 w-4" />
          <span>{t.settings.pinSection}</span>
        </div>
        <p className="text-xs font-medium text-[#1E1B4B]/70">
          {t.settings.pinDescription}
        </p>

        <div className="space-y-2.5">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pinInput}
            onChange={(e) =>
              setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))
            }
            placeholder={t.settings.pinPlaceholder}
            className="min-h-[56px] w-full min-w-0 rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] px-4 text-center text-2xl font-black tracking-[0.4em] tabular-nums text-[#1E1B4B] placeholder:text-base placeholder:font-semibold placeholder:tracking-normal placeholder:text-[#1E1B4B]/45 focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSavePin}
            className="min-h-[56px] w-full rounded-xl bg-[#6B1D2F] px-4 text-sm font-extrabold text-[#FAF7F0] active:scale-95 transition"
          >
            {t.settings.setPin}
          </button>
        </div>

        {hasPin && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleLockNow}
              className="min-h-[56px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-[#1E1B4B]/30 bg-[#FAF7F0] px-2 text-xs sm:text-sm font-extrabold text-[#1E1B4B] active:scale-95"
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {lang === "te" ? "ఇప్పుడే లాక్" : "Lock Now"}
              </span>
            </button>
            <button
              type="button"
              onClick={handleRemovePin}
              className="min-h-[56px] min-w-0 rounded-xl border border-[#DC2626]/30 bg-[#FEE2E2] px-2 text-xs sm:text-sm font-extrabold text-[#DC2626] active:scale-95"
            >
              <span className="truncate block">{t.settings.removePin}</span>
            </button>
          </div>
        )}

        {/* Fingerprint / Biometric Unlock */}
        <div className="register-stitch pt-3 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#6B1D2F]/10 text-[#6B1D2F]">
                <Fingerprint className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-[#1E1B4B]">
                  {t.settings.biometricTitle}
                </div>
                <p className="text-[11px] font-medium text-[#1E1B4B]/65">
                  {t.settings.biometricDesc}
                </p>
              </div>
            </div>

            {biometricSupported === true && (
              <button
                type="button"
                role="switch"
                aria-checked={biometricEnabled}
                aria-label={t.settings.biometricTitle}
                disabled={biometricLoading}
                onClick={() => void handleToggleBiometric()}
                className={`min-h-[56px] min-w-[78px] shrink-0 flex items-center justify-center gap-1.5 rounded-2xl px-3.5 text-xs font-black transition active:scale-95 disabled:opacity-60 ${
                  biometricEnabled
                    ? "bg-[#6B1D2F] text-[#EAB308] border border-[#521423]"
                    : "border border-[#E2D9C8] bg-[#FAF7F0] text-[#1E1B4B]"
                }`}
              >
                {biometricLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>{biometricEnabled ? "ON" : "OFF"}</span>
                )}
              </button>
            )}
          </div>

          {biometricSupported === false && (
            <p className="rounded-xl bg-[#FAF7F0] border border-[#E2D9C8] px-3 py-2 text-xs font-semibold text-[#1E1B4B]/65">
              {t.settings.biometricUnsupported}
            </p>
          )}

          {biometricSupported === true && !hasPin && !biometricEnabled && (
            <p className="text-[11px] font-semibold text-[#D97706]">
              {t.settings.biometricPinRequired}
            </p>
          )}
        </div>

        {pinMessage && (
          <p
            className={`text-xs font-bold ${
              pinMessage.isError ? "text-[#DC2626]" : "text-[#16A34A]"
            }`}
          >
            {pinMessage.text}
          </p>
        )}
      </section>

      {/* Workers & Count Registers */}
      <section className="register-card rounded-2xl p-4 space-y-2.5">
        <div className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
          {t.settings.workersSection}
        </div>
        <div className="grid grid-cols-1 gap-2">
          <Link
            href="/poorna"
            className="min-h-[56px] flex items-center justify-between gap-3 rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] px-3.5 py-2.5 active:bg-[#F3EDE0] transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Scissors className="h-5 w-5 shrink-0 text-[#6B1D2F]" />
              <div className="min-w-0">
                <div className="truncate text-sm font-extrabold text-[#1E1B4B]">
                  {t.poorna.title}
                </div>
                <div className="truncate text-[11px] font-semibold text-[#1E1B4B]/65">
                  {t.poorna.subtitle}
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#6B1D2F]/60" />
          </Link>

          <Link
            href="/chethipani"
            className="min-h-[56px] flex items-center justify-between gap-3 rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] px-3.5 py-2.5 active:bg-[#F3EDE0] transition"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <HandCoins className="h-5 w-5 shrink-0 text-[#6B1D2F]" />
              <div className="min-w-0">
                <div className="truncate text-sm font-extrabold text-[#1E1B4B]">
                  {t.chethipani.title}
                </div>
                <div className="truncate text-[11px] font-semibold text-[#1E1B4B]/65">
                  {t.chethipani.subtitle}
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#6B1D2F]/60" />
          </Link>
        </div>
      </section>

      {/* Account */}
      <section className="register-card rounded-2xl p-4 space-y-3">
        <div className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
          {t.settings.accountSection}
        </div>
        {accountInfo && (
          <div className="rounded-xl bg-[#FAF7F0] border border-[#E2D9C8] p-3 text-sm space-y-0.5">
            <div className="font-extrabold text-[#1E1B4B]">
              {accountInfo.shopName}
            </div>
            <div className="text-xs font-semibold text-[#1E1B4B]/65 tabular-nums">
              {accountInfo.email} • Next Slip #{accountInfo.nextOrderNumber}
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl border border-[#DC2626]/30 bg-[#FEE2E2] font-extrabold text-[#DC2626] active:scale-95"
        >
          <LogOut className="h-5 w-5" />
          <span>{t.auth.signOut}</span>
        </button>
      </section>
    </div>
  );
}
