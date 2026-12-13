/**
 * Normalizes Indian mobile numbers to +91[6-9]XXXXXXXXX.
 * Returns null if the digits do not form a valid 10-digit Indian mobile number.
 */
export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  let tenDigits = digits;
  if (digits.length === 12 && digits.startsWith("91")) {
    tenDigits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    tenDigits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(tenDigits)) {
    return null;
  }
  return `+91${tenDigits}`;
}

/**
 * Extracts raw 10 digits for display inside a +91 prefixed mobile input.
 */
export function extractTenDigits(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

/**
 * Formats +919876543210 into +91 98765 43210 for readable display.
 */
export function formatIndianPhoneDisplay(phone: string): string {
  const normalized = normalizeIndianPhone(phone);
  if (!normalized) return phone;
  const ten = normalized.slice(3);
  return `+91 ${ten.slice(0, 5)} ${ten.slice(5)}`;
}

/**
 * Strips '+' from +91XXXXXXXXXX for wa.me/91XXXXXXXXXX links.
 */
export function toWhatsAppNumber(phone: string): string {
  const normalized = normalizeIndianPhone(phone);
  if (normalized) return normalized.slice(1);
  return phone.replace(/\D/g, "");
}
