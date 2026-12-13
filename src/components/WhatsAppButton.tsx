"use client";

import React from "react";
import { MessageCircle } from "lucide-react";
import { toWhatsAppNumber } from "@/lib/phone";
import { getGarmentLabel } from "@/config/garmentTemplates";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { CustomerLanguage } from "@/lib/supabase/types";

export interface WhatsAppOrderInfo {
  orderNumber: number;
  customerName: string;
  customerPhone: string;
  customerLanguage?: CustomerLanguage;
  garmentType: string;
  quantity: number;
  deliveryDate: string;
  totalAmount: number;
  balanceDue: number;
}

interface WhatsAppButtonProps {
  order: WhatsAppOrderInfo;
  mode: "ready" | "receipt";
  className?: string;
  compact?: boolean;
}

export function buildWhatsAppLink(
  order: WhatsAppOrderInfo,
  mode: "ready" | "receipt"
): string {
  const num = toWhatsAppNumber(order.customerPhone);
  const garmentEn = getGarmentLabel(order.garmentType, "en");
  const garmentTe = getGarmentLabel(order.garmentType, "te");
  const paid = Math.max(0, order.totalAmount - order.balanceDue);
  const custLang = order.customerLanguage;

  let lines: string[];
  if (mode === "ready") {
    if (custLang === "en") {
      lines = [
        `Hello ${order.customerName}! 👋`,
        `Your *${garmentEn}* (Order #${order.orderNumber}, Qty: ${order.quantity}) is *READY for pickup* at Kuttu Boutique.`,
        order.balanceDue > 0
          ? `Balance Due: ₹${order.balanceDue.toFixed(0)}`
          : `Paid in Full ✅`,
        `Please collect at your convenience.`,
      ];
    } else if (custLang === "te") {
      lines = [
        `నమస్కారం ${order.customerName} గారు 🙏`,
        `మీ *${garmentTe} (${garmentEn})* ఆర్డర్ #${order.orderNumber} (సంఖ్య: ${order.quantity}) సిద్ధంగా ఉంది! ✅`,
        order.balanceDue > 0
          ? `బాకీ మొత్తం: ₹${order.balanceDue.toFixed(0)}`
          : `చెల్లింపు పూర్తయింది ✅`,
        `దయచేసి వచ్చి తీసుకోగలరు.`,
      ];
    } else {
      lines = [
        `నమస్కారం ${order.customerName} గారు 🙏`,
        `మీ *${garmentTe} (${garmentEn})* ఆర్డర్ #${order.orderNumber} సిద్ధంగా ఉంది!`,
        ``,
        `Hello ${order.customerName}, your *${garmentEn}* (Order #${order.orderNumber}, Qty: ${order.quantity}) is *READY for pickup* at Kuttu Boutique.`,
        order.balanceDue > 0
          ? `బాకీ మొత్తం / Balance Due: ₹${order.balanceDue.toFixed(0)}`
          : `చెల్లింపు పూర్తయింది / Paid in Full ✅`,
        `దయచేసి వచ్చి తీసుకోగలరు.`,
      ];
    }
  } else {
    lines = [
      `నమస్కారం ${order.customerName} గారు 🙏`,
      `కుట్టు (Kuttu) ఆర్డర్ రసీదు — *#${order.orderNumber}*`,
      `రకం / Garment: ${garmentTe} (${garmentEn}) x ${order.quantity}`,
      `డెలివరీ తేదీ / Delivery: ${order.deliveryDate}`,
      `మొత్తం / Total: ₹${order.totalAmount.toFixed(0)}`,
      `చెల్లించినది / Paid: ₹${paid.toFixed(0)}`,
      `బాకీ / Balance Due: ₹${order.balanceDue.toFixed(0)}`,
      `ధన్యవాదాలు / Thank you!`,
    ];
  }

  const encoded = encodeURIComponent(lines.join("\n"));
  return `https://wa.me/${num}?text=${encoded}`;
}

export function WhatsAppButton({
  order,
  mode,
  className = "",
  compact = false,
}: WhatsAppButtonProps) {
  const { t } = useI18n();
  const href = buildWhatsAppLink(order, mode);

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex min-h-[56px] items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 font-bold text-white shadow-sm hover:bg-[#15803D] active:scale-95 transition ${className}`}
    >
      <MessageCircle className="h-5 w-5 shrink-0" />
      <span>
        {compact
          ? t.whatsapp.readyButton
          : mode === "ready"
          ? t.orders.sendPickupAlert
          : t.whatsapp.confirmButton}
      </span>
    </a>
  );
}
