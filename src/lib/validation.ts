import { normalizeIndianPhone } from "./phone";

export interface BilingualValidationError {
  en: string;
  te: string;
}

export function pickValidationMessage(
  err: BilingualValidationError,
  lang: "en" | "te"
): string {
  return lang === "te" ? err.te : err.en;
}

export function validateIndianPhoneInput(
  rawPhone: string
): { normalized: string | null; error: BilingualValidationError | null } {
  const normalized = normalizeIndianPhone(rawPhone);
  if (!normalized) {
    return {
      normalized: null,
      error: {
        en: "Enter a valid 10-digit Indian mobile starting with 6–9 (e.g. 9876543210).",
        te: "6–9 తో మొదలయ్యే సరైన 10 అంకెల మొబైల్ నంబర్ నమోదు చేయండి.",
      },
    };
  }
  return { normalized, error: null };
}

export function validateCustomerInput(input: {
  name: string;
  phoneDigits: string;
}): { normalizedPhone: string | null; error: BilingualValidationError | null } {
  if (!input.name.trim()) {
    return {
      normalizedPhone: null,
      error: {
        en: "Please enter the customer's name.",
        te: "దయచేసి కస్టమర్ పేరు నమోదు చేయండి.",
      },
    };
  }

  const { normalized, error } = validateIndianPhoneInput(input.phoneDigits);
  if (error || !normalized) {
    return { normalizedPhone: null, error };
  }

  return { normalizedPhone: normalized, error: null };
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function validateOrderInput(input: {
  items: Array<{ quantity: number; unitPrice: number }>;
  advancePaid: number;
  deliveryDate: string;
  startDate?: string;
}): BilingualValidationError | null {
  if (input.items.length === 0) {
    return {
      en: "Add at least one garment item.",
      te: "కనీసం ఒక డ్రెస్ రకం చేర్చండి.",
    };
  }

  let totalAmount = 0;
  for (const item of input.items) {
    if (!Number.isFinite(item.quantity) || item.quantity < 1) {
      return {
        en: "Quantity must be at least 1 for every garment.",
        te: "ప్రతి డ్రెస్ సంఖ్య కనీసం 1 ఉండాలి.",
      };
    }
    if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
      return {
        en: "Amount per item cannot be negative.",
        te: "ఒక్కో దాని ధర 0 కంటే తక్కువ ఉండకూడదు.",
      };
    }
    totalAmount += item.unitPrice * item.quantity;
  }

  if (!Number.isFinite(totalAmount) || totalAmount < 0) {
    return {
      en: "Total amount cannot be negative.",
      te: "మొత్తం ఖర్చు 0 కంటే తక్కువ ఉండకూడదు.",
    };
  }

  if (!Number.isFinite(input.advancePaid) || input.advancePaid < 0) {
    return {
      en: "Advance paid cannot be negative.",
      te: "అడ్వాన్స్ మొత్తం 0 కంటే తక్కువ ఉండకూడదు.",
    };
  }

  if (input.advancePaid > totalAmount) {
    return {
      en: "Advance paid cannot exceed the total amount.",
      te: "అడ్వాన్స్ చెల్లింపు మొత్తం ఖర్చు కంటే ఎక్కువ ఉండకూడదు.",
    };
  }

  if (!isValidIsoDate(input.deliveryDate)) {
    return {
      en: "Please select a valid delivery date.",
      te: "దయచేసి సరైన డెలివరీ తేదీని ఎంచుకోండి.",
    };
  }

  if (
    input.startDate &&
    isValidIsoDate(input.startDate) &&
    input.deliveryDate < input.startDate
  ) {
    return {
      en: "Due date cannot be earlier than the order start date.",
      te: "డెలివరీ తేదీ ఆర్డర్ తేదీ కంటే ముందుగా ఉండకూడదు.",
    };
  }

  return null;
}

export function validateDeliveredCollection(
  amountText: string,
  balanceDue: number
): { value: number | null; error: BilingualValidationError | null } {
  const val = Number(amountText);
  if (!Number.isFinite(val) || val <= 0 || val > balanceDue) {
    return {
      value: null,
      error: {
        en: `Enter an amount between ₹1 and ₹${balanceDue.toFixed(0)}.`,
        te: `₹1 నుండి ₹${balanceDue.toFixed(0)} మధ్యలో మొత్తం నమోదు చేయండి.`,
      },
    };
  }
  return { value: val, error: null };
}
