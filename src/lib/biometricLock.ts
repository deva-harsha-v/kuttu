export const BIOMETRIC_ENABLED_KEY = "kuttu_biometric_enabled";
export const BIOMETRIC_CRED_ID_KEY = "kuttu_biometric_cred_id";
export const BIOMETRIC_CHANGE_EVENT = "kuttu:biometric-change";

function toBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return buffer;
}

function randomArrayBuffer(length: number): ArrayBuffer {
  const buffer = new ArrayBuffer(length);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return buffer;
}

export async function isBiometricSupported(): Promise<boolean> {
  try {
    if (
      typeof window === "undefined" ||
      !window.PublicKeyCredential ||
      typeof window.PublicKeyCredential
        .isUserVerifyingPlatformAuthenticatorAvailable !== "function" ||
      !navigator.credentials
    ) {
      return false;
    }
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function isBiometricEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const enabled = window.localStorage.getItem(BIOMETRIC_ENABLED_KEY);
    const credId = window.localStorage.getItem(BIOMETRIC_CRED_ID_KEY);
    return enabled === "true" && Boolean(credId && credId.length > 0);
  } catch {
    return false;
  }
}

export async function registerBiometricUnlock(
  userLabel: string
): Promise<boolean> {
  try {
    const supported = await isBiometricSupported();
    if (!supported || !navigator.credentials?.create) {
      return false;
    }

    const label = userLabel.trim() || "Kuttu Shop Owner";
    const challenge = randomArrayBuffer(32);
    const userId = randomArrayBuffer(16);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: "Kuttu Tailor Register",
          id: window.location.hostname,
        },
        user: {
          id: userId,
          name: label,
          displayName: label,
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
          residentKey: "discouraged",
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential || !credential.rawId) {
      return false;
    }

    const encodedId = toBase64Url(credential.rawId);
    window.localStorage.setItem(BIOMETRIC_CRED_ID_KEY, encodedId);
    window.localStorage.setItem(BIOMETRIC_ENABLED_KEY, "true");
    window.dispatchEvent(new CustomEvent(BIOMETRIC_CHANGE_EVENT));
    return true;
  } catch {
    return false;
  }
}

export async function verifyBiometricUnlock(): Promise<boolean> {
  try {
    if (typeof window === "undefined" || !navigator.credentials?.get) {
      return false;
    }
    const enabled = window.localStorage.getItem(BIOMETRIC_ENABLED_KEY);
    const savedCredId = window.localStorage.getItem(BIOMETRIC_CRED_ID_KEY);
    if (enabled !== "true" || !savedCredId) {
      return false;
    }

    const rawIdBuffer = fromBase64Url(savedCredId);
    const challenge = randomArrayBuffer(32);

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: rawIdBuffer,
            type: "public-key",
            transports: ["internal"],
          },
        ],
        userVerification: "required",
        timeout: 60000,
      },
    });

    return Boolean(assertion);
  } catch {
    return false;
  }
}

export function disableBiometricUnlock(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(BIOMETRIC_ENABLED_KEY);
    window.localStorage.removeItem(BIOMETRIC_CRED_ID_KEY);
    window.dispatchEvent(new CustomEvent(BIOMETRIC_CHANGE_EVENT));
  } catch {
    // ignore storage errors
  }
}
