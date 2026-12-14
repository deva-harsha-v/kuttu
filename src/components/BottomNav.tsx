"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarCheck,
  Users,
  Plus,
  ClipboardList,
  Settings,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/I18nProvider";

export function BottomNav() {
  const pathname = usePathname();
  const { t } = useI18n();

  const isActive = (path: string) =>
    pathname === path || pathname.startsWith(`${path}/`);

  return (
    <nav
      aria-label="Primary Navigation"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-[#E2D9C8] bg-[#FAF7F0]/95 backdrop-blur-md pb-safe shadow-[0_-6px_20px_rgba(30,27,75,0.06)]"
    >
      <div className="mx-auto flex max-w-xl items-center justify-between px-2 py-1.5 gap-1">
        <Link
          href="/today"
          className={`relative flex flex-1 min-h-[56px] flex-col items-center justify-center rounded-xl px-1 transition-colors ${
            isActive("/today")
              ? "bg-[#6B1D2F]/10 text-[#6B1D2F] font-bold"
              : "text-[#1E1B4B]/65 hover:bg-[#EFE8D8]/60"
          }`}
        >
          {isActive("/today") && (
            <span className="absolute top-1 h-1 w-5 rounded-full bg-[#6B1D2F]" />
          )}
          <CalendarCheck className="h-5 w-5 shrink-0" />
          <span className="mt-0.5 text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.today}
          </span>
        </Link>

        <Link
          href="/customers"
          className={`relative flex flex-1 min-h-[56px] flex-col items-center justify-center rounded-xl px-1 transition-colors ${
            isActive("/customers")
              ? "bg-[#6B1D2F]/10 text-[#6B1D2F] font-bold"
              : "text-[#1E1B4B]/65 hover:bg-[#EFE8D8]/60"
          }`}
        >
          {isActive("/customers") && (
            <span className="absolute top-1 h-1 w-5 rounded-full bg-[#6B1D2F]" />
          )}
          <Users className="h-5 w-5 shrink-0" />
          <span className="mt-0.5 text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.customers}
          </span>
        </Link>

        <Link
          href="/order/new"
          className="flex flex-[1.2] min-h-[56px] flex-col items-center justify-center rounded-2xl bg-[#EAB308] px-2 text-[#1E1B4B] font-extrabold shadow-[0_2px_0_#CA8A04] active:translate-y-0.5 active:shadow-none transition border border-[#CA8A04]/70"
        >
          <Plus className="h-5 w-5 stroke-[2.75]" />
          <span className="mt-0.5 text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.newOrder.replace(/^\+\s*/, "")}
          </span>
        </Link>

        <Link
          href="/orders"
          className={`relative flex flex-1 min-h-[56px] flex-col items-center justify-center rounded-xl px-1 transition-colors ${
            isActive("/orders")
              ? "bg-[#6B1D2F]/10 text-[#6B1D2F] font-bold"
              : "text-[#1E1B4B]/65 hover:bg-[#EFE8D8]/60"
          }`}
        >
          {isActive("/orders") && (
            <span className="absolute top-1 h-1 w-5 rounded-full bg-[#6B1D2F]" />
          )}
          <ClipboardList className="h-5 w-5 shrink-0" />
          <span className="mt-0.5 text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.orders}
          </span>
        </Link>

        <Link
          href="/settings"
          className={`relative flex flex-1 min-h-[56px] flex-col items-center justify-center rounded-xl px-1 transition-colors ${
            isActive("/settings")
              ? "bg-[#6B1D2F]/10 text-[#6B1D2F] font-bold"
              : "text-[#1E1B4B]/65 hover:bg-[#EFE8D8]/60"
          }`}
        >
          {isActive("/settings") && (
            <span className="absolute top-1 h-1 w-5 rounded-full bg-[#6B1D2F]" />
          )}
          <Settings className="h-5 w-5 shrink-0" />
          <span className="mt-0.5 text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.settings}
          </span>
        </Link>
      </div>
    </nav>
  );
}
