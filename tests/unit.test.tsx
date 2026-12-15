import React, { useState } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { v2 as cloudinary } from "cloudinary";
import {
  extractTenDigits,
  formatIndianPhoneDisplay,
  normalizeIndianPhone,
  toWhatsAppNumber,
} from "@/lib/phone";
import { buildWhatsAppLink } from "@/components/WhatsAppButton";
import { MeasurementGrid } from "@/components/MeasurementGrid";
import { I18nProvider } from "@/lib/i18n/I18nProvider";
import {
  enqueueMultiOrder,
  enqueueOrder,
  listQueuedOrders,
  processOfflineQueue,
} from "@/lib/offlineQueue";
import {
  BIOMETRIC_CRED_ID_KEY,
  BIOMETRIC_ENABLED_KEY,
  disableBiometricUnlock,
  isBiometricEnabled,
  isBiometricSupported,
  registerBiometricUnlock,
  verifyBiometricUnlock,
} from "@/lib/biometricLock";
import {
  PIN_STORAGE_KEY,
  PIN_UNLOCKED_SESSION_KEY,
  PinLockGate,
} from "@/components/PinLockGate";
import enDict from "@/lib/i18n/en.json";
import teDict from "@/lib/i18n/te.json";
import type { MeasurementSpecs } from "@/lib/supabase/types";

const mockRouterReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockRouterReplace,
    push: vi.fn(),
    back: vi.fn(),
  }),
}));

const mockExchangeCodeForSession = vi.fn();
const mockGetUser = vi.fn();
const mockProfileSelect = vi.fn();
const mockServerRpc = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
      getUser: mockGetUser,
    },
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: mockProfileSelect,
              single: mockProfileSelect,
            }),
          }),
        };
      }
      return {};
    },
    rpc: mockServerRpc,
  }),
}));

import { GET as authCallbackGET } from "@/app/auth/callback/route";
import { POST as supabaseProxyPOST } from "@/app/api/supabase/[...path]/route";
import { formatSupabaseError } from "@/lib/supabase/client";
import { NextRequest } from "next/server";
import { POST as signUploadPOST } from "@/app/api/sign-upload/route";

describe("1. Indian Phone Normalization & WhatsApp Links", () => {
  it("normalizes valid Indian mobile formats to +91[6-9]XXXXXXXXX", () => {
    expect(normalizeIndianPhone("98765 43210")).toBe("+919876543210");
    expect(normalizeIndianPhone("09876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("+91-9876543210")).toBe("+919876543210");
    expect(extractTenDigits("+91 98765 43210")).toBe("9876543210");
    expect(formatIndianPhoneDisplay("+919876543210")).toBe("+91 98765 43210");
    expect(toWhatsAppNumber("+919876543210")).toBe("919876543210");
  });

  it("rejects invalid Indian mobile numbers", () => {
    expect(normalizeIndianPhone("12345")).toBeNull();
    expect(normalizeIndianPhone("5123456789")).toBeNull();
    expect(normalizeIndianPhone("0000000000")).toBeNull();
  });

  it("builds valid wa.me links with bilingual Telugu + English text", () => {
    const readyUrl = buildWhatsAppLink(
      {
        orderNumber: 104,
        customerName: "Lakshmi",
        customerPhone: "+919876543210",
        garmentType: "blouse",
        quantity: 2,
        deliveryDate: "2026-12-20",
        totalAmount: 1000,
        balanceDue: 400,
      },
      "ready"
    );

    expect(readyUrl.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    const decodedReady = decodeURIComponent(readyUrl.split("?text=")[1]);
    expect(decodedReady).toContain("#104");
    expect(decodedReady).toContain("Lakshmi");
    expect(decodedReady).toContain("400");
    expect(decodedReady).toContain("నమస్కారం");
  });
});

describe("2. Auth Callback Open-Redirect Guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExchangeCodeForSession.mockResolvedValue({ error: null });
    mockServerRpc.mockResolvedValue({ data: "shop-1", error: null });
  });

  it("allows valid single-slash internal paths like /customers", async () => {
    const req = new Request(
      "http://localhost:3000/auth/callback?code=abc&next=/customers"
    );
    const res = await authCallbackGET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/customers");
  });

  it("blocks external, protocol-relative, and backslash open-redirect attempts", async () => {
    const malicious = [
      "https://evil.com",
      "//evil.com",
      "/\\evil.com",
      "javascript:alert(1)",
      "http://phishing.test/today",
      "%2f%2fevil.com",
    ];

    for (const nextVal of malicious) {
      const req = new Request(
        `http://localhost:3000/auth/callback?code=abc&next=${encodeURIComponent(
          nextVal
        )}`
      );
      const res = await authCallbackGET(req);
      expect(res.headers.get("location")).toBe("http://localhost:3000/today");
    }
  });

  it("maps exchange errors safely to /login?error=auth_failed without raw error text", async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      error: { message: "Internal PostgreSQL secret detail" },
    });
    const req = new Request(
      "http://localhost:3000/auth/callback?code=bad&next=/customers"
    );
    const res = await authCallbackGET(req);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_failed"
    );
  });
});

describe("3. Signed Cloudinary Upload Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CLOUDINARY_CLOUD_NAME = "demo-cloud";
    process.env.CLOUDINARY_API_KEY = "demo-key";
    process.env.CLOUDINARY_API_SECRET = "super-secret-hmac-key";
  });

  it("returns 401 for unauthenticated requests", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await signUploadPOST();
    expect(res.status).toBe(401);
  });

  it("returns a valid HMAC signature scoped strictly to kuttu/<shop_id>", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    });
    mockProfileSelect.mockResolvedValue({
      data: { shop_id: "shop-abc-123" },
      error: null,
    });

    const res = await signUploadPOST();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      timestamp: number;
      folder: string;
      signature: string;
      apiKey: string;
      cloudName: string;
    };

    expect(body.folder).toBe("kuttu/shop-abc-123");
    expect(body.cloudName).toBe("demo-cloud");
    expect(body.apiKey).toBe("demo-key");

    const expectedSig = cloudinary.utils.api_sign_request(
      { timestamp: body.timestamp, folder: "kuttu/shop-abc-123" },
      "super-secret-hmac-key"
    );
    expect(body.signature).toBe(expectedSig);
  });
});

describe("4. MeasurementGrid Dropdown & Fraction Chips", () => {
  function ControlledBlouseGrid({
    onSpecsSpy,
  }: {
    onSpecsSpy: (s: MeasurementSpecs) => void;
  }) {
    const [specs, setSpecs] = useState<MeasurementSpecs>({});
    return (
      <I18nProvider>
        <MeasurementGrid
          garmentType="blouse"
          specs={specs}
          onChangeSpecs={(next) => {
            setSpecs(next);
            onSpecsSpy(next);
          }}
        />
      </I18nProvider>
    );
  }

  it("renders the exact 10 primary ordered blouse fields in the dropdown and applies ¼ / ½ / ¾ chips", () => {
    const spy = vi.fn();
    render(<ControlledBlouseGrid onSpecsSpy={spy} />);

    const select = screen.getByLabelText(/Jump to Measurement/i);
    const optionTexts = Array.from(select.querySelectorAll("option"))
      .slice(1, 11)
      .map((o) => o.textContent?.trim());

    expect(optionTexts).toEqual([
      "Shoulder",
      "Collar",
      "Front Neck",
      "Back Neck",
      "Blouse Length",
      "Hand Length",
      "Arm Hole",
      "Hand Loose",
      "Chest Loose",
      "Waist Loose",
    ]);

    const chestInput = screen.getByLabelText("Chest Loose") as HTMLInputElement;
    fireEvent.focus(chestInput);
    fireEvent.change(chestInput, { target: { value: "36" } });
    expect(chestInput.value).toBe("36");

    fireEvent.click(screen.getByRole("button", { name: "¼" }));
    expect(chestInput.value).toBe("36.25");

    fireEvent.click(screen.getByRole("button", { name: "½" }));
    expect(chestInput.value).toBe("36.5");

    fireEvent.click(screen.getByRole("button", { name: "¾" }));
    expect(chestInput.value).toBe("36.75");
  });
});

describe("5. Offline Queue Contract (IndexedDB + Cloudinary + RPC)", () => {
  beforeEach(() => {
    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
    });
  });

  it("persists an offline order with photo Blob and reconciles Cloudinary upload before RPC", async () => {
    const reqId = "11111111-1111-4111-8111-111111111111";
    const fakeBlob = new Blob(["fabric-bytes"], { type: "image/webp" });

    await enqueueOrder({
      client_request_id: reqId,
      blobs: [fakeBlob],
      uploadedPublicIds: [],
      customerName: "Anitha",
      customerPhone: "+919876543210",
      createdAt: new Date().toISOString(),
      payload: {
        p_client_request_id: reqId,
        p_customer_id: null,
        p_customer_name: "Anitha",
        p_customer_phone: "+919876543210",
        p_garment_type: "blouse",
        p_specs: { chest_loose: "36.5" },
        p_fit_notes: null,
        p_save_measurements: true,
        p_quantity: 1,
        p_design_notes: "Piping",
        p_photo_public_ids: [],
        p_lining_included: true,
        p_delivery_date: "2026-12-20",
        p_total_amount: 700,
        p_advance: 200,
      },
    });

    const beforeSync = await listQueuedOrders();
    expect(beforeSync.some((r) => r.client_request_id === reqId)).toBe(true);

    const callOrder: string[] = [];
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("/api/sign-upload")) {
          callOrder.push("sign-upload");
          return new Response(
            JSON.stringify({
              timestamp: 1700000000,
              folder: "kuttu/shop-1",
              signature: "sig-1",
              apiKey: "key-1",
              cloudName: "demo-cloud",
            }),
            { status: 200 }
          );
        }
        if (url.includes("api.cloudinary.com")) {
          callOrder.push("cloudinary-upload");
          return new Response(
            JSON.stringify({ public_id: "kuttu/shop-1/fabric_99" }),
            { status: 200 }
          );
        }
        return new Response("unexpected", { status: 500 });
      });

    const rpcMock = vi.fn().mockImplementation(async (fnName, params) => {
      callOrder.push(`rpc:${fnName}`);
      return {
        data: {
          id: "order-uuid-1",
          order_number: 101,
          client_request_id: params.p_client_request_id,
          photo_public_ids: params.p_photo_public_ids,
        },
        error: null,
      };
    });

    const result = await processOfflineQueue({
      rpc: rpcMock,
    } as never);

    expect(callOrder).toEqual([
      "sign-upload",
      "cloudinary-upload",
      "rpc:create_order",
    ]);
    expect(rpcMock).toHaveBeenCalledWith(
      "create_order",
      expect.objectContaining({
        p_client_request_id: reqId,
        p_photo_public_ids: ["kuttu/shop-1/fabric_99"],
      })
    );
    expect(result.syncedOrders).toHaveLength(1);
    expect(result.failedCount).toBe(0);

    const afterSync = await listQueuedOrders();
    expect(afterSync.some((r) => r.client_request_id === reqId)).toBe(false);

    fetchSpy.mockRestore();
  });

  it("reconciles multi-garment categorized photos and invokes create_multi_order", async () => {
    const groupId = "22222222-2222-4222-8222-222222222222";
    const itemReqId = "33333333-3333-4333-8333-333333333333";
    const clothBlob = new Blob(["cloth"], { type: "image/webp" });
    const designBlob = new Blob(["design"], { type: "image/webp" });

    await enqueueMultiOrder({
      client_request_id: groupId,
      order_group_id: groupId,
      customer_id: null,
      customer_language: "te",
      start_date: "2026-12-14",
      delivery_date: "2026-12-21",
      advance: 500,
      customerName: "Padma",
      customerPhone: "+919876543211",
      createdAt: new Date().toISOString(),
      items: [
        {
          client_request_id: itemReqId,
          order_kind: "new_cloth",
          target_group: "women",
          garment_type: "blouse",
          specs: { shoulder: "14.5" },
          fit_notes: null,
          save_measurements: true,
          quantity: 2,
          unit_price: 800,
          design_notes: "Boat neck",
          lining_included: true,
          photoBlobs: {
            cloth: [clothBlob],
            design: [designBlob],
            measurement_ref: [],
          },
          uploadedCategorizedPhotos: {
            cloth: [],
            design: [],
            measurement_ref: [],
          },
        },
      ],
    });

    let uploadCounter = 0;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("/api/sign-upload")) {
          return new Response(
            JSON.stringify({
              timestamp: 1700000000,
              folder: "kuttu/shop-1",
              signature: "sig",
              apiKey: "key",
              cloudName: "demo-cloud",
            }),
            { status: 200 }
          );
        }
        uploadCounter += 1;
        return new Response(
          JSON.stringify({ public_id: `kuttu/shop-1/img_${uploadCounter}` }),
          { status: 200 }
        );
      });

    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ id: "ord-2", order_number: 102, client_request_id: itemReqId }],
      error: null,
    });

    const res = await processOfflineQueue({ rpc: rpcMock } as never);
    expect(res.syncedOrders).toHaveLength(1);
    expect(rpcMock).toHaveBeenCalledWith(
      "create_multi_order",
      expect.objectContaining({
        p_order_group_id: groupId,
        p_items: [
          expect.objectContaining({
            client_request_id: itemReqId,
            categorized_photos: {
              cloth: ["kuttu/shop-1/img_1"],
              design: ["kuttu/shop-1/img_2"],
              measurement_ref: [],
            },
          }),
        ],
      })
    );
    expect(await listQueuedOrders()).toHaveLength(0);
    fetchSpy.mockRestore();
  });
});

describe("6. Bilingual Translation Parity (en.json vs te.json)", () => {
  function flattenKeys(
    obj: Record<string, unknown>,
    prefix = ""
  ): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(obj)) {
      const nextKey = prefix ? `${prefix}.${key}` : key;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        Object.assign(
          result,
          flattenKeys(value as Record<string, unknown>, nextKey)
        );
      } else {
        result[nextKey] = String(value ?? "");
      }
    }
    return result;
  }

  it("ensures every key in en.json exists with a non-empty Telugu string in te.json", () => {
    const enFlat = flattenKeys(enDict as Record<string, unknown>);
    const teFlat = flattenKeys(teDict as Record<string, unknown>);

    const missingKeys: string[] = [];
    const emptyKeys: string[] = [];

    for (const key of Object.keys(enFlat)) {
      if (!(key in teFlat)) {
        missingKeys.push(key);
      } else if (!teFlat[key].trim()) {
        emptyKeys.push(key);
      }
    }

    expect(missingKeys).toEqual([]);
    expect(emptyKeys).toEqual([]);
  });
});

describe("7. Biometric Lock Helper & PinLockGate Fallback", () => {
  const originalPublicKeyCred = globalThis.PublicKeyCredential;
  const originalCredentials = navigator.credentials;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  function installWebAuthnMocks(opts: {
    platformAvailable: boolean;
    createImpl?: () => Promise<unknown>;
    getImpl?: () => Promise<unknown>;
  }) {
    Object.defineProperty(globalThis, "PublicKeyCredential", {
      configurable: true,
      value: {
        isUserVerifyingPlatformAuthenticatorAvailable: vi
          .fn()
          .mockResolvedValue(opts.platformAvailable),
      },
    });
    Object.defineProperty(navigator, "credentials", {
      configurable: true,
      value: {
        create: vi.fn(
          opts.createImpl ||
            (async () => ({
              rawId: new Uint8Array([1, 2, 3, 4]).buffer,
            }))
        ),
        get: vi.fn(
          opts.getImpl ||
            (async () => ({
              id: "AQIDBA",
            }))
        ),
      },
    });
  }

  function restoreWebAuthn() {
    Object.defineProperty(globalThis, "PublicKeyCredential", {
      configurable: true,
      value: originalPublicKeyCred,
    });
    Object.defineProperty(navigator, "credentials", {
      configurable: true,
      value: originalCredentials,
    });
  }

  it("registers, verifies, handles cancel safely, and disables WebAuthn credentials", async () => {
    installWebAuthnMocks({ platformAvailable: true });
    expect(await isBiometricSupported()).toBe(true);

    const registered = await registerBiometricUnlock("lakshmi@kuttu.shop");
    expect(registered).toBe(true);
    expect(isBiometricEnabled()).toBe(true);
    expect(window.localStorage.getItem(BIOMETRIC_ENABLED_KEY)).toBe("true");
    expect(window.localStorage.getItem(BIOMETRIC_CRED_ID_KEY)).toBe("AQIDBA");

    expect(await verifyBiometricUnlock()).toBe(true);
    expect(navigator.credentials.get).toHaveBeenCalledWith(
      expect.objectContaining({
        publicKey: expect.objectContaining({
          userVerification: "required",
          timeout: 60000,
          allowCredentials: [
            expect.objectContaining({
              type: "public-key",
              transports: ["internal"],
            }),
          ],
        }),
      })
    );

    // Cancelled / failed verification returns false without throwing
    installWebAuthnMocks({
      platformAvailable: true,
      getImpl: async () => {
        throw new Error("User cancelled");
      },
    });
    expect(await verifyBiometricUnlock()).toBe(false);

    disableBiometricUnlock();
    expect(isBiometricEnabled()).toBe(false);
    expect(window.localStorage.getItem(BIOMETRIC_CRED_ID_KEY)).toBeNull();
    restoreWebAuthn();
  });

  it("renders fingerprint unlock button and falls back cleanly to 4-digit PIN when cancelled", async () => {
    installWebAuthnMocks({
      platformAvailable: true,
      getImpl: async () => {
        throw new Error("Cancelled");
      },
    });
    window.localStorage.setItem(PIN_STORAGE_KEY, "2580");
    window.localStorage.setItem(BIOMETRIC_ENABLED_KEY, "true");
    window.localStorage.setItem(BIOMETRIC_CRED_ID_KEY, "AQIDBA");

    render(
      <I18nProvider>
        <PinLockGate>
          <div>Unlocked Register</div>
        </PinLockGate>
      </I18nProvider>
    );

    // Fingerprint button renders alongside PIN keypad
    expect(
      await screen.findByRole("button", { name: /Unlock with Fingerprint/i })
    ).toBeInTheDocument();

    // Auto-prompt ran and showed fallback hint after cancellation
    expect(
      await screen.findByText(/Fingerprint not completed/i)
    ).toBeInTheDocument();

    // 4-digit PIN keypad still unlocks cleanly
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    fireEvent.click(screen.getByRole("button", { name: "5" }));
    fireEvent.click(screen.getByRole("button", { name: "8" }));
    fireEvent.click(screen.getByRole("button", { name: "0" }));

    expect(await screen.findByText("Unlocked Register")).toBeInTheDocument();
    expect(window.sessionStorage.getItem(PIN_UNLOCKED_SESSION_KEY)).toBe("1");
    restoreWebAuthn();
  });
});

describe("8. Network Resilience, Proxy Security & Error Formatting", () => {
  it("formats raw network errors cleanly while preserving real database errors", () => {
    expect(
      formatSupabaseError(
        new TypeError("Failed to fetch (jhwqyhmuombbvjyckymd.supabase.co)"),
        "Fallback"
      )
    ).toBe("Cannot reach server right now. Check your internet connection and try again.");

    expect(
      formatSupabaseError(
        new Error("Settlement exceeds outstanding blouse count"),
        "Fallback"
      )
    ).toBe("Settlement exceeds outstanding blouse count");
  });

  it("blocks disallowed paths on /api/supabase/[...path] with 403", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    try {
      const req = new NextRequest(
        "http://localhost:3000/api/supabase/admin/v1/users",
        { method: "POST" }
      );
      const res = await supabaseProxyPOST(req, {
        params: Promise.resolve({ path: ["admin", "v1", "users"] }),
      });
      expect(res.status).toBe(403);
    } finally {
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    }
  });
});
