"use client";

import React, { useState } from "react";
import { Mail, Scissors, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n/I18nProvider";

export default function LoginPage() {
  const { lang, setLang, t } = useI18n();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setErrorMsg(error.message);
        setLoading(false);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
      setLoading(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setErrorMsg(error.message);
      } else {
        setSent(true);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh register-paper flex flex-col justify-between px-5 py-8">
      <div className="mx-auto w-full max-w-md flex justify-end">
        <button
          type="button"
          onClick={() => setLang(lang === "en" ? "te" : "en")}
          className="min-h-[48px] rounded-xl border-2 border-[#E7E0D2] bg-white px-4 text-sm font-bold text-[#6B1D2F]"
        >
          {lang === "en" ? "తెలుగు" : "English"}
        </button>
      </div>

      <main className="mx-auto w-full max-w-md space-y-6 my-auto">
        <div className="text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-[#6B1D2F] text-[#EAB308] shadow-lg">
            <Scissors className="h-10 w-10" />
          </div>
          <h1 className="mt-4 text-3xl font-black tracking-tight text-[#6B1D2F]">
            {t.auth.signInTitle}
          </h1>
          <p className="mt-1 text-base font-medium text-[#1E1B4B]/75">
            {t.auth.signInSubtitle}
          </p>
        </div>

        <div className="rounded-3xl border-2 border-[#E7E0D2] bg-white p-5 shadow-sm space-y-4">
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleLogin}
            className="min-h-[56px] w-full flex items-center justify-center gap-3 rounded-2xl bg-[#EAB308] px-4 text-base font-extrabold text-[#1E1B4B] shadow-xs active:scale-95 transition disabled:opacity-60"
          >
            <Sparkles className="h-5 w-5" />
            <span>{t.auth.googleSignIn}</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="grow border-t border-[#E7E0D2]" />
            <span className="mx-3 text-xs font-bold uppercase tracking-wider text-[#1E1B4B]/50">
              {t.auth.orEmail}
            </span>
            <div className="grow border-t border-[#E7E0D2]" />
          </div>

          {sent ? (
            <div className="rounded-2xl bg-[#DCFCE7] p-4 text-center text-sm font-bold text-[#15803D]">
              {t.auth.magicLinkSent}
            </div>
          ) : (
            <form onSubmit={handleMagicLink} className="space-y-3">
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-[#1E1B4B]/50" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.auth.emailPlaceholder}
                  className="min-h-[56px] w-full rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] pl-11 pr-4 text-base font-medium text-[#1E1B4B] focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-[56px] w-full rounded-2xl bg-[#6B1D2F] px-4 text-base font-bold text-[#FAF7F0] active:scale-95 transition disabled:opacity-60"
              >
                {t.auth.sendMagicLink}
              </button>
            </form>
          )}

          {errorMsg && (
            <p className="rounded-xl bg-[#FEE2E2] p-3 text-center text-sm font-semibold text-[#DC2626]">
              {errorMsg}
            </p>
          )}
        </div>
      </main>

      <p className="text-center text-xs font-medium text-[#1E1B4B]/50">
        Kuttu (కుట్టు) • Boutique Register PWA
      </p>
    </div>
  );
}
