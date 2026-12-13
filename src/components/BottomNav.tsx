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
      className="fixed bottom-0 inset-x-0 z-40 border-t-2 border-[#E7E0D2] bg-[#FAF7F0]/95 backdrop-blur-md pb-safe shadow-[0_-4px_16px_rgba(30,27,75,0.06)]"
    >
      <div className="mx-auto flex max-w-xl items-center justify-between px-1.5 py-1.5 gap-1">
        <Link
          href="/today"
          className={`flex flex-1 min-h-[56px] flex-col items-center justify-center rounded-xl px-1 transition-colors ${
            isActive("/today")
              ? "bg-[#6B1D2F]/10 text-[#6B1D2F] font-semibold"
              : "text-[#1E1B4B]/70 hover:bg-[#E7E0D2]/40"
          }`}
        >
          <CalendarCheck className="h-5 w-5 shrink-0" />
          <span className="mt-0.5 text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.today}
          </span>
        </Link>

        <Link
          href="/customers"
          className={`flex flex-1 min-h-[56px] flex-col items-center justify-center rounded-xl px-1 transition-colors ${
            isActive("/customers")
              ? "bg-[#6B1D2F]/10 text-[#6B1D2F] font-semibold"
              : "text-[#1E1B4B]/70 hover:bg-[#E7E0D2]/40"
          }`}
        >
          <Users className="h-5 w-5 shrink-0" />
          <span className="mt-0.5 text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.customers}
          </span>
        </Link>

        <Link
          href="/order/new"
          className="flex flex-[1.25] min-h-[56px] flex-col items-center justify-center rounded-2xl bg-[#EAB308] px-2 text-[#1E1B4B] font-bold shadow-sm active:scale-95 transition-transform border border-[#CA8A04]"
        >
          <Plus className="h-6 w-6 stroke-[2.75]" />
          <span className="text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.newOrder.replace(/^\+\s*/, "")}
          </span>
        </Link>

        <Link
          href="/orders"
          className={`flex flex-1 min-h-[56px] flex-col items-center justify-center rounded-xl px-1 transition-colors ${
            isActive("/orders")
              ? "bg-[#6B1D2F]/10 text-[#6B1D2F] font-semibold"
              : "text-[#1E1B4B]/70 hover:bg-[#E7E0D2]/40"
          }`}
        >
          <ClipboardList className="h-5 w-5 shrink-0" />
          <span className="mt-0.5 text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.orders}
          </span>
        </Link>

        <Link
          href="/settings"
          className={`flex flex-1 min-h-[56px] flex-col items-center justify-center rounded-xl px-1 transition-colors ${
            isActive("/settings")
              ? "bg-[#6B1D2F]/10 text-[#6B1D2F] font-semibold"
              : "text-[#1E1B4B]/70 hover:bg-[#E7E0D2]/40"
          }`}
        >
          <Settings className="h-5 w-5 shrink-0" />
          <span className="mt-0.5 text-[11px] leading-tight text-center truncate max-w-full">
            {t.nav.settings}
          </span>
        </Link>
      </div>
    </nav>
  );
}
