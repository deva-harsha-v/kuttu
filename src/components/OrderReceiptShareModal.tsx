"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, MessageCircle, MessageSquare, Send } from "lucide-react";
import type {
  CustomerLanguage,
  OrderKind,
  TargetGroup,
} from "@/lib/supabase/types";
import { getGarmentLabel } from "@/config/garmentTemplates";
import { normalizeIndianPhone, toWhatsAppNumber } from "@/lib/phone";
import { useI18n } from "@/lib/i18n/I18nProvider";

export interface ReceiptLineItem {
  orderNumber?: number;
  orderKind: OrderKind;
  targetGroup: TargetGroup;
  garmentType: string;
  quantity: number;
  unitPrice: number;
}

interface OrderReceiptShareModalProps {
  open: boolean;
  shopName: string;
  customerName: string;
  customerPhone: string;
  customerLanguage: CustomerLanguage;
  deliveryDate: string;
  items: ReceiptLineItem[];
  totalAmount: number;
  advancePaid: number;
  isOffline: boolean;
  onSkip: () => void;
}

type SendChannel = "whatsapp" | "sms" | "both";

function formatReceiptDate(isoDate: string, lang: CustomerLanguage): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3) return isoDate;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return dt.toLocaleDateString(lang === "te" ? "en-IN" : "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function buildInitialReceiptMessage(params: {
  shopName: string;
  customerName: string;
  customerLanguage: CustomerLanguage;
  deliveryDate: string;
  items: ReceiptLineItem[];
  totalAmount: number;
  advancePaid: number;
}): string {
  const {
    shopName,
    customerName,
    customerLanguage,
    deliveryDate,
    items,
    totalAmount,
    advancePaid,
  } = params;
  const balanceDue = Math.max(0, totalAmount - advancePaid);
  const formattedDate = formatReceiptDate(deliveryDate, customerLanguage);

  const slipNumbers = items
    .map((i) => i.orderNumber)
    .filter((n): n is number => typeof n === "number" && n > 0);
  const slipTag =
    slipNumbers.length > 0
      ? ` (${slipNumbers.map((n) => `#${n}`).join(", ")})`
      : "";

  const targetNames: Record<TargetGroup, { en: string; te: string }> = {
    women: { en: "Women", te: "మహిళలు" },
    men: { en: "Men", te: "పురుషులు" },
    kids: { en: "Kids", te: "పిల్లలు" },
  };

  if (customerLanguage === "te") {
    const lineItems = items
      .map((it) => {
        const gTe = getGarmentLabel(it.garmentType, "te");
        const tTe = targetNames[it.targetGroup]?.te || "";
        const sub = Math.round(it.quantity * it.unitPrice);
        const slip = it.orderNumber ? `#${it.orderNumber} ` : "";
        return `• ${slip}${tTe} - ${gTe} - ${it.quantity}×₹${it.unitPrice.toLocaleString(
          "en-IN"
        )} = ₹${sub.toLocaleString("en-IN")}`;
      })
      .join("\n");

    return [
      `నమస్కారం ${customerName} గారు! 🙏`,
      ``,
      `✅ మీ ఆర్డర్ *${shopName}* లో స్వీకరించబడింది${slipTag}.`,
      ``,
      `*📋 ఆర్డర్ వివరాలు:*`,
      lineItems,
      ``,
      `📅 డెలివరీ తేదీ: *${formattedDate}*`,
      `💰 మొత్తం: *₹${totalAmount.toLocaleString("en-IN")}*`,
      `💳 అడ్వాన్స్ చెల్లింపు: *₹${advancePaid.toLocaleString("en-IN")}*`,
      `💵 బాకీ మొత్తం: *₹${balanceDue.toLocaleString("en-IN")}*`,
      ``,
      `✨ మీ ఆర్డర్ సిద్ధం కాగానే మీకు తెలియజేస్తాము!`,
    ].join("\n");
  }

  const lineItems = items
    .map((it) => {
      const gEn = getGarmentLabel(it.garmentType, "en");
      const tEn = targetNames[it.targetGroup]?.en || "";
      const sub = Math.round(it.quantity * it.unitPrice);
      const slip = it.orderNumber ? `#${it.orderNumber} ` : "";
      return `• ${slip}${tEn} - ${gEn} - ${it.quantity}×₹${it.unitPrice.toLocaleString(
        "en-IN"
      )} = ₹${sub.toLocaleString("en-IN")}`;
    })
    .join("\n");

  return [
    `Hi ${customerName}! 👋`,
    ``,
    `✅ Your order has been received at *${shopName}*${slipTag}.`,
    ``,
    `*📋 Order Details:*`,
    lineItems,
    ``,
    `📅 Delivery by: *${formattedDate}*`,
    `💰 Total: *₹${totalAmount.toLocaleString("en-IN")}*`,
    `💳 Advance Paid: *₹${advancePaid.toLocaleString("en-IN")}*`,
    `💵 Balance Due: *₹${balanceDue.toLocaleString("en-IN")}*`,
    ``,
    `✨ We'll notify you when your order is ready!`,
  ].join("\n");
}

export function OrderReceiptShareModal({
  open,
  shopName,
  customerName,
  customerPhone,
  customerLanguage,
  deliveryDate,
  items,
  totalAmount,
  advancePaid,
  isOffline,
  onSkip,
}: OrderReceiptShareModalProps) {
  const { lang, t } = useI18n();
  const [channel, setChannel] = useState<SendChannel>("whatsapp");
  const initialMsg = useMemo(
    () =>
      buildInitialReceiptMessage({
        shopName,
        customerName,
        customerLanguage,
        deliveryDate,
        items,
        totalAmount,
        advancePaid,
      }),
    [
      shopName,
      customerName,
      customerLanguage,
      deliveryDate,
      items,
      totalAmount,
      advancePaid,
    ]
  );
  const [editedMessage, setEditedMessage] = useState<string | null>(null);
  const message = editedMessage ?? initialMsg;

  if (!open) return null;

  const waNum = toWhatsAppNumber(customerPhone);
  const smsNum = normalizeIndianPhone(customerPhone) || customerPhone;

  const handleSend = () => {
    const encoded = encodeURIComponent(message);
    if (channel === "whatsapp" || channel === "both") {
      window.open(
        `https://wa.me/${waNum}?text=${encoded}`,
        "_blank",
        "noopener,noreferrer"
      );
    }
    if (channel === "sms" || channel === "both") {
      window.location.href = `sms:${smsNum}?body=${encoded}`;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#E2D9C8] bg-[#FAF7F0] shadow-2xl max-h-[92dvh] overflow-y-auto">
        <div className="tape-rule" />
        <div className="p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#DCFCE7] text-[#16A34A]">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-xl font-black text-[#1E1B4B]">
              {t.wizard.savedOnline}
            </h2>
            <p className="text-sm font-bold text-[#1E1B4B]/70">
              {lang === "te"
                ? `${customerName} ${t.wizard.notifyPrompt} ${t.wizard.viaWhatsApp}`
                : `${t.wizard.notifyPrompt} ${customerName} ${t.wizard.viaWhatsApp}`}
            </p>
            {isOffline && (
              <p className="mt-1 rounded-lg bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-bold text-[#D97706]">
                {t.wizard.savedOffline}
              </p>
            )}
          </div>
        </div>

        {/* Editable WhatsApp/SMS Message Preview Box */}
        <div className="register-card rounded-2xl p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-extrabold text-[#16A34A]">
            <span className="flex items-center gap-1.5">
              <MessageCircle className="h-4 w-4" />
              {t.wizard.messagePreview}
            </span>
            <span className="rounded-md bg-[#F3EDE0] px-2 py-0.5 text-[10px] font-bold text-[#6B1D2F]">
              {customerLanguage === "te" ? "తెలుగు" : "English"}
            </span>
          </div>
          <textarea
            rows={9}
            value={message}
            onChange={(e) => setEditedMessage(e.target.value)}
            className="w-full rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] p-3 text-sm font-medium leading-relaxed text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
          />
        </div>

        {/* Channel Selector Pills */}
        <div className="space-y-1.5">
          <span className="block text-xs font-bold uppercase tracking-wider text-[#1E1B4B]/70">
            {t.wizard.sendVia}
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                {
                  id: "whatsapp" as const,
                  label: t.wizard.channelWhatsApp,
                  icon: <MessageCircle className="h-4 w-4" />,
                },
                {
                  id: "sms" as const,
                  label: t.wizard.channelSms,
                  icon: <MessageSquare className="h-4 w-4" />,
                },
                {
                  id: "both" as const,
                  label: t.wizard.channelBoth,
                  icon: <Send className="h-4 w-4" />,
                },
              ] as const
            ).map((opt) => {
              const active = channel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChannel(opt.id)}
                  className={`min-h-[56px] flex items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-extrabold transition ${
                    active
                      ? "border-2 border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0]"
                      : "border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B]"
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Skip & Send */}
        <div className="register-stitch flex items-center gap-2.5 pt-3">
          <button
            type="button"
            onClick={onSkip}
            className="min-h-[56px] flex-1 rounded-2xl border border-[#E2D9C8] bg-[#FFFDF9] font-extrabold text-[#1E1B4B] active:scale-95"
          >
            {t.wizard.skip}
          </button>
          <button
            type="button"
            onClick={handleSend}
            className="min-h-[56px] flex-[1.5] flex items-center justify-center gap-2 rounded-2xl bg-[#16A34A] px-4 font-extrabold text-white shadow-sm active:scale-95"
          >
            <MessageCircle className="h-5 w-5" />
            <span>{t.wizard.send}</span>
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}
