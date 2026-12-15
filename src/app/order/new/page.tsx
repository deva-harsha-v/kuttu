"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  IndianRupee,
  ListChecks,
  Loader2,
  Minus,
  Plus,
  Ruler,
  Scissors,
  Search,
  Shirt,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { createClient, formatSupabaseError } from "@/lib/supabase/client";
import type {
  Customer,
  CustomerLanguage,
  Measurement,
  MeasurementSpecs,
  Order,
  OrderKind,
  TargetGroup,
} from "@/lib/supabase/types";
import {
  GARMENT_TEMPLATES,
  GARMENT_TYPES,
  getGarmentLabel,
  type GarmentType,
} from "@/config/garmentTemplates";
import {
  extractTenDigits,
  formatIndianPhoneDisplay,
} from "@/lib/phone";
import {
  pickValidationMessage,
  validateCustomerInput,
  validateIndianPhoneInput,
  validateOrderInput,
} from "@/lib/validation";
import { enqueueMultiOrder, processOfflineQueue } from "@/lib/offlineQueue";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { PinLockGate } from "@/components/PinLockGate";
import { MeasurementGrid } from "@/components/MeasurementGrid";
import {
  PhotoCapture,
  type CategorizedPhotoBlobs,
} from "@/components/PhotoCapture";
import { VoiceNoteButton } from "@/components/VoiceNoteButton";
import { GarmentIcon, TargetGroupIcon } from "@/components/GarmentIcon";
import { CustomerFormModal } from "@/components/CustomerFormModal";
import { DeliveryCalendarModal } from "@/components/DeliveryCalendarModal";
import {
  OrderReceiptShareModal,
  type ReceiptLineItem,
} from "@/components/OrderReceiptShareModal";

interface GarmentOrderDraft {
  id: string;
  orderKind: OrderKind;
  targetGroup: TargetGroup;
  garmentType: GarmentType;
  quantity: number;
  unitPriceText: string;
  designNotes: string;
  liningIncluded: boolean;
  saveMeasurements: boolean;
  measurementsExpanded: boolean;
  editedSpecs: MeasurementSpecs | null;
  editedFitNotes: string | null;
  photoBlobs: CategorizedPhotoBlobs;
}

function getIstDatePlusDays(days: number): string {
  const nowIst = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  nowIst.setDate(nowIst.getDate() + days);
  return [
    nowIst.getFullYear(),
    String(nowIst.getMonth() + 1).padStart(2, "0"),
    String(nowIst.getDate()).padStart(2, "0"),
  ].join("-");
}

function getThisFridayIst(): string {
  const nowIst = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  const day = nowIst.getDay();
  let delta = (5 - day + 7) % 7;
  if (delta === 0) delta = 7;
  return getIstDatePlusDays(delta);
}

function formatDdMmYyyy(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function createEmptyGarmentDraft(index: number): GarmentOrderDraft {
  return {
    id: `g-${Date.now()}-${index}`,
    orderKind: "new_cloth",
    targetGroup: "women",
    garmentType: "blouse",
    quantity: 1,
    unitPriceText: "",
    designNotes: "",
    liningIncluded: false,
    saveMeasurements: true,
    measurementsExpanded: false,
    editedSpecs: null,
    editedFitNotes: null,
    photoBlobs: { cloth: [], design: [], measurement_ref: [] },
  };
}

function NewOrderWizardContent() {
  const { lang, t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);

  const preselectedCustomerId = searchParams.get("customerId");

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Customer
  const [customerSearch, setCustomerSearch] = useState("");
  const [manualCustomer, setManualCustomer] = useState<Customer | null>(null);
  const [clearedPreselect, setClearedPreselect] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhoneDigits, setNewPhoneDigits] = useState("");
  const [newCustomerLang, setNewCustomerLang] =
    useState<CustomerLanguage>("te");
  const [showFullCustomerModal, setShowFullCustomerModal] = useState(false);

  // Step 2: Multi-Garment Repeater
  const [garments, setGarments] = useState<GarmentOrderDraft[]>(() => [
    createEmptyGarmentDraft(1),
  ]);

  // Step 3: Schedule & Payment
  const [startDate, setStartDate] = useState(() => getIstDatePlusDays(0));
  const [deliveryDate, setDeliveryDate] = useState(() =>
    getIstDatePlusDays(7)
  );
  const [advanceText, setAdvanceText] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Post-save Share Modal State
  const [shareState, setShareState] = useState<{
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
  } | null>(null);

  const { data: shopInfo } = useQuery({
    queryKey: ["shop_account"],
    queryFn: async () => {
      const { data } = await supabase
        .from("shops")
        .select("name")
        .maybeSingle();
      return data?.name || "Kuttu Boutique";
    },
  });

  const { data: customers = [] } = useQuery<Customer[]>({
    queryKey: ["customers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .eq("archived", false)
        .order("created_at", { ascending: false })
        .limit(250);
      if (error) throw error;
      return (data || []) as Customer[];
    },
  });

  const selectedCustomer = useMemo(() => {
    if (manualCustomer) return manualCustomer;
    if (!clearedPreselect && preselectedCustomerId) {
      return customers.find((c) => c.id === preselectedCustomerId) ?? null;
    }
    return null;
  }, [manualCustomer, clearedPreselect, preselectedCustomerId, customers]);

  const { data: customerMeasurements = [] } = useQuery<Measurement[]>({
    queryKey: ["wizard_customer_measurements", selectedCustomer?.id],
    enabled: Boolean(selectedCustomer?.id),
    queryFn: async () => {
      if (!selectedCustomer) return [];
      const { data, error } = await supabase
        .from("measurements")
        .select("*")
        .eq("customer_id", selectedCustomer.id);
      if (error) throw error;
      return (data || []) as Measurement[];
    },
  });

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 6);
    const digits = q.replace(/\D/g, "");
    return customers
      .filter((c) => {
        const nameMatch = c.name.toLowerCase().includes(q);
        const phoneMatch = digits
          ? c.phone.replace(/\D/g, "").includes(digits)
          : c.phone.includes(q);
        return nameMatch || phoneMatch;
      })
      .slice(0, 8);
  }, [customers, customerSearch]);

  const getSavedMeasurementForType = (
    gt: GarmentType
  ): Measurement | undefined =>
    customerMeasurements.find((m) => m.garment_type === gt);

  const updateGarment = (
    id: string,
    updater: (curr: GarmentOrderDraft) => GarmentOrderDraft
  ) => {
    setGarments((prev) => prev.map((g) => (g.id === id ? updater(g) : g)));
  };

  const addGarmentCard = () => {
    setGarments((prev) => [...prev, createEmptyGarmentDraft(prev.length + 1)]);
  };

  const removeGarmentCard = (id: string) => {
    setGarments((prev) =>
      prev.length > 1 ? prev.filter((g) => g.id !== id) : prev
    );
  };

  const grandTotal = useMemo(
    () =>
      garments.reduce((sum, g) => {
        const price = Math.max(0, Number(g.unitPriceText || 0));
        return sum + price * Math.max(1, g.quantity);
      }, 0),
    [garments]
  );

  const advanceAmount = Math.max(0, Number(advanceText || 0));
  const balanceDue = Math.max(0, grandTotal - advanceAmount);

  const validateStep1 = (): boolean => {
    if (selectedCustomer) return true;
    const { error } = validateCustomerInput({
      name: newName,
      phoneDigits: newPhoneDigits,
    });
    if (error) {
      setErrorMsg(pickValidationMessage(error, lang));
      return false;
    }
    return true;
  };

  const handleNext = () => {
    setErrorMsg(null);
    if (step === 1) {
      if (!validateStep1()) return;
      setStep(2);
    } else if (step === 2) {
      const step2Err = validateOrderInput({
        items: garments.map((g) => ({
          quantity: g.quantity,
          unitPrice: Number(g.unitPriceText || 0),
        })),
        advancePaid: 0,
        deliveryDate,
      });
      if (step2Err) {
        setErrorMsg(pickValidationMessage(step2Err, lang));
        return;
      }
      setStep(3);
    }
  };

  const handleSaveOrder = async () => {
    setErrorMsg(null);
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    const orderErr = validateOrderInput({
      items: garments.map((g) => ({
        quantity: g.quantity,
        unitPrice: Number(g.unitPriceText || 0),
      })),
      advancePaid: Number(advanceText || 0),
      deliveryDate,
      startDate,
    });
    if (orderErr) {
      setErrorMsg(pickValidationMessage(orderErr, lang));
      return;
    }

    setSaving(true);
    try {
      const orderGroupId = crypto.randomUUID();
      const customerName = selectedCustomer
        ? selectedCustomer.name
        : newName.trim();
      const customerPhone = selectedCustomer
        ? selectedCustomer.phone
        : validateIndianPhoneInput(newPhoneDigits).normalized!;
      const customerLanguage: CustomerLanguage = selectedCustomer
        ? selectedCustomer.preferred_language || "te"
        : newCustomerLang;

      const queuedItems = garments.map((g) => {
        const saved = getSavedMeasurementForType(g.garmentType);
        const specs = g.editedSpecs ?? saved?.specs ?? {};
        const fitNotes = (g.editedFitNotes ?? saved?.fit_notes ?? "").trim() || null;
        const unitPrice = Math.max(0, Number(g.unitPriceText || 0));

        return {
          client_request_id: crypto.randomUUID(),
          order_kind: g.orderKind,
          target_group: g.targetGroup,
          garment_type: g.garmentType,
          specs,
          fit_notes: fitNotes,
          save_measurements: g.saveMeasurements,
          quantity: Math.max(1, g.quantity),
          unit_price: unitPrice,
          design_notes: g.designNotes.trim() || null,
          lining_included: g.liningIncluded,
          photoBlobs: g.photoBlobs,
          uploadedCategorizedPhotos: {
            cloth: [],
            design: [],
            measurement_ref: [],
          },
        };
      });

      await enqueueMultiOrder({
        client_request_id: orderGroupId,
        order_group_id: orderGroupId,
        customer_id: selectedCustomer ? selectedCustomer.id : null,
        customer_language: customerLanguage,
        customer_avatar: selectedCustomer?.avatar_public_id ?? null,
        start_date: startDate,
        delivery_date: deliveryDate,
        advance: advanceAmount,
        items: queuedItems,
        customerName,
        customerPhone,
        createdAt: new Date().toISOString(),
      });

      window.dispatchEvent(new CustomEvent("kuttu:queue-updated"));

      let syncedOrders: Order[] = [];
      let isOffline = !navigator.onLine;

      if (navigator.onLine) {
        const res = await processOfflineQueue(supabase);
        window.dispatchEvent(new CustomEvent("kuttu:queue-updated"));
        const groupSet = new Set(queuedItems.map((i) => i.client_request_id));
        syncedOrders = res.syncedOrders.filter((o) =>
          groupSet.has(o.client_request_id)
        );
        if (syncedOrders.length > 0) {
          isOffline = false;
          await queryClient.invalidateQueries({
            queryKey: ["dashboard_orders"],
          });
          await queryClient.invalidateQueries({ queryKey: ["orders"] });
          await queryClient.invalidateQueries({ queryKey: ["customers"] });
          await queryClient.invalidateQueries({
            queryKey: ["delivery_calendar_load"],
          });
        } else {
          isOffline = true;
        }
      }

      const receiptItems: ReceiptLineItem[] = garments.map((g, idx) => {
        const matched = syncedOrders.find(
          (o) => o.client_request_id === queuedItems[idx].client_request_id
        );
        return {
          orderNumber: matched?.order_number,
          orderKind: g.orderKind,
          targetGroup: g.targetGroup,
          garmentType: g.garmentType,
          quantity: Math.max(1, g.quantity),
          unitPrice: Math.max(0, Number(g.unitPriceText || 0)),
        };
      });

      setShareState({
        open: true,
        shopName: shopInfo || "Kuttu Boutique",
        customerName,
        customerPhone,
        customerLanguage,
        deliveryDate,
        items: receiptItems,
        totalAmount: grandTotal,
        advancePaid: advanceAmount,
        isOffline,
      });
    } catch (err) {
      setErrorMsg(formatSupabaseError(err, t.common.error));
    } finally {
      setSaving(false);
    }
  };

  const stepMeta =
    step === 1
      ? { title: t.wizard.step1Title, sub: t.wizard.step1Subtitle }
      : step === 2
      ? { title: t.wizard.step2Title, sub: t.wizard.step2Subtitle }
      : { title: t.wizard.step3Title, sub: t.wizard.step3Subtitle };

  return (
    <div className="min-h-dvh register-paper pb-28">
      <div className="tape-rule" />
      <div className="mx-auto max-w-xl px-4 pt-4 space-y-4">
        {/* Top Bar */}
        <header className="flex items-center justify-between border-b border-[#E2D9C8] pb-3">
          <button
            type="button"
            onClick={() =>
              step > 1 ? setStep((step - 1) as 1 | 2) : router.back()
            }
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B]"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <h1 className="text-xl font-black text-[#6B1D2F]">
            {t.wizard.title}
          </h1>

          <button
            type="button"
            onClick={() => router.push("/today")}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B]"
            aria-label={t.common.close}
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Step Headline */}
        <div>
          <h2 className="border-l-4 border-[#6B1D2F] pl-2.5 text-2xl font-black text-[#6B1D2F]">
            {stepMeta.title}
          </h2>
          <p className="pl-3.5 text-sm font-semibold text-[#1E1B4B]/65">
            {stepMeta.sub}
          </p>
        </div>

        {/* Visual 3-Step Indicator */}
        <div className="register-card rounded-2xl px-4 py-3">
          <div className="flex items-center justify-between">
            {[
              { num: 1 as const, label: t.wizard.step1 },
              { num: 2 as const, label: t.wizard.step2 },
              { num: 3 as const, label: t.wizard.step3 },
            ].map((item, idx) => {
              const isCurrent = step === item.num;
              const isDone = item.num < step;
              return (
                <React.Fragment key={item.num}>
                  <button
                    type="button"
                    onClick={() => {
                      if (item.num < step) setStep(item.num);
                    }}
                    className="flex flex-col items-center gap-1"
                  >
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-black tabular-nums transition ${
                        isCurrent
                          ? "bg-[#EAB308] text-[#1E1B4B] ring-4 ring-[#EAB308]/25"
                          : isDone
                          ? "bg-[#6B1D2F] text-[#FAF7F0]"
                          : "bg-[#F3EDE0] text-[#1E1B4B]/50"
                      }`}
                    >
                      {isDone ? <Check className="h-4 w-4 stroke-[3]" /> : item.num}
                    </span>
                    <span
                      className={`text-[11px] font-extrabold ${
                        isCurrent || isDone
                          ? "text-[#6B1D2F]"
                          : "text-[#1E1B4B]/50"
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                  {idx < 2 && (
                    <div
                      className={`mx-2 h-0.5 flex-1 ${
                        item.num < step ? "bg-[#6B1D2F]" : "bg-[#E7E0D2]"
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* STEP 1: Customer */}
        {step === 1 && (
          <div className="space-y-4">
            {selectedCustomer ? (
              <div className="flex items-center justify-between rounded-2xl border-2 border-[#16A34A] bg-[#DCFCE7]/50 p-4">
                <div className="flex items-center gap-3">
                  <UserCheck className="h-6 w-6 text-[#16A34A]" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-black text-[#1E1B4B]">
                        {selectedCustomer.name}
                      </span>
                      <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-black text-[#6B1D2F]">
                        {selectedCustomer.preferred_language === "en"
                          ? "EN"
                          : "తెలుగు"}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-[#6B1D2F] tabular-nums">
                      {formatIndianPhoneDisplay(selectedCustomer.phone)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setManualCustomer(null);
                    setClearedPreselect(true);
                  }}
                  className="min-h-[44px] rounded-xl bg-white px-3 text-xs font-extrabold text-[#1E1B4B] border border-[#E7E0D2]"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="register-card rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
                      {t.wizard.pickCustomer}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowFullCustomerModal(true)}
                      className="inline-flex items-center gap-1 text-xs font-extrabold text-[#6B1D2F] underline underline-offset-2"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>{t.customers.addCustomer}</span>
                    </button>
                  </div>
                  <div className="relative">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-[#1E1B4B]/50" />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder={t.customers.searchPlaceholder}
                      className="min-h-[56px] w-full rounded-xl border border-[#E2D9C8] bg-[#FAF7F0] pl-11 pr-3 text-base font-bold tabular-nums text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
                    />
                  </div>
                  {filteredCustomers.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {filteredCustomers.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setManualCustomer(c)}
                          className="min-h-[48px] rounded-xl border border-[#E7E0D2] bg-[#FAF7F0] px-3 py-1.5 text-left active:bg-[#EAB308]/30"
                        >
                          <div className="text-sm font-extrabold text-[#1E1B4B]">
                            {c.name}
                          </div>
                          <div className="text-[11px] font-bold text-[#6B1D2F] tabular-nums">
                            {formatIndianPhoneDisplay(c.phone)}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border-2 border-[#E7E0D2] bg-white p-3.5 space-y-3">
                  <div className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
                    {t.wizard.newCustomer}
                  </div>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={t.customers.name}
                    className="min-h-[56px] w-full rounded-xl border-2 border-[#E7E0D2] bg-[#FAF7F0] px-4 text-base font-bold text-[#1E1B4B]"
                  />
                  <div className="flex items-center rounded-xl border-2 border-[#E7E0D2] bg-[#FAF7F0] px-3">
                    <span className="pr-2 border-r border-[#E7E0D2] text-base font-extrabold text-[#6B1D2F] tabular-nums">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={newPhoneDigits}
                      onChange={(e) =>
                        setNewPhoneDigits(extractTenDigits(e.target.value))
                      }
                      placeholder="9876543210"
                      className="min-h-[56px] w-full bg-transparent pl-3 text-lg font-extrabold tabular-nums text-[#1E1B4B] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewCustomerLang("te")}
                      className={`min-h-[48px] rounded-xl border-2 text-xs font-extrabold ${
                        newCustomerLang === "te"
                          ? "border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0]"
                          : "border-[#E7E0D2] bg-[#FAF7F0] text-[#1E1B4B]"
                      }`}
                    >
                      తెలుగు (Telugu)
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewCustomerLang("en")}
                      className={`min-h-[48px] rounded-xl border-2 text-xs font-extrabold ${
                        newCustomerLang === "en"
                          ? "border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0]"
                          : "border-[#E7E0D2] bg-[#FAF7F0] text-[#1E1B4B]"
                      }`}
                    >
                      English
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 2: Multi-Garment Repeater */}
        {step === 2 && (
          <div className="space-y-4">
            <p className="text-sm font-bold text-[#1E1B4B]/70">
              {t.wizard.addGarmentsHeading}
            </p>

            {garments.map((g, idx) => {
              const savedMeasurement = getSavedMeasurementForType(g.garmentType);
              const previousSpecs = savedMeasurement?.specs ?? {};
              const activeSpecs = g.editedSpecs ?? savedMeasurement?.specs ?? {};
              const activeFitNotes =
                g.editedFitNotes ?? savedMeasurement?.fit_notes ?? "";
              const itemSubtotal =
                Math.max(0, Number(g.unitPriceText || 0)) *
                Math.max(1, g.quantity);

              return (
                <div
                  key={g.id}
                  className="rounded-3xl border-2 border-[#E7E0D2] bg-white overflow-hidden shadow-xs"
                >
                  {/* Card Banner */}
                  <div className="flex items-center justify-between bg-[#6B1D2F] px-4 py-3 text-[#FAF7F0]">
                    <span className="text-base font-black tabular-nums">
                      {t.wizard.garmentCardTitle} #{idx + 1}
                      {" • "}
                      <span className="text-[#EAB308]">
                        {getGarmentLabel(g.garmentType, lang)}
                      </span>
                    </span>
                    {garments.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeGarmentCard(g.id)}
                        aria-label={`Delete garment ${idx + 1}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/15 text-[#FAF7F0] active:scale-95"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    )}
                  </div>

                  <div className="p-3.5 space-y-4">
                    {/* New Cloth vs Alteration Segmented Toggle */}
                    <div className="grid grid-cols-2 rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] p-1 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateGarment(g.id, (curr) => ({
                            ...curr,
                            orderKind: "new_cloth",
                          }))
                        }
                        className={`min-h-[56px] flex items-center justify-center gap-2 rounded-xl text-sm font-extrabold transition ${
                          g.orderKind === "new_cloth"
                            ? "bg-[#EAB308] text-[#1E1B4B] shadow-xs"
                            : "text-[#1E1B4B]/70"
                        }`}
                      >
                        <Shirt className="h-4 w-4" />
                        <span>{t.orderKinds.new_cloth}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateGarment(g.id, (curr) => ({
                            ...curr,
                            orderKind: "alteration",
                          }))
                        }
                        className={`min-h-[56px] flex items-center justify-center gap-2 rounded-xl text-sm font-extrabold transition ${
                          g.orderKind === "alteration"
                            ? "bg-[#EAB308] text-[#1E1B4B] shadow-xs"
                            : "text-[#1E1B4B]/70"
                        }`}
                      >
                        <Scissors className="h-4 w-4" />
                        <span>{t.orderKinds.alteration}</span>
                      </button>
                    </div>

                    {/* Who is this garment for? */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-black uppercase tracking-wider text-[#1E1B4B]/65">
                        {t.wizard.whoIsGarmentFor}
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(["women", "men", "kids"] as TargetGroup[]).map(
                          (tg) => {
                            const active = g.targetGroup === tg;
                            return (
                              <button
                                key={tg}
                                type="button"
                                onClick={() =>
                                  updateGarment(g.id, (curr) => ({
                                    ...curr,
                                    targetGroup: tg,
                                  }))
                                }
                                className={`min-h-[56px] flex flex-col items-center justify-center gap-1 rounded-2xl border-2 px-2 py-2 text-xs font-extrabold transition ${
                                  active
                                    ? "border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0]"
                                    : "border-[#E7E0D2] bg-[#FAF7F0] text-[#1E1B4B]"
                                }`}
                              >
                                <TargetGroupIcon
                                  group={tg}
                                  className="h-5 w-5"
                                />
                                <span>{t.targets[tg]}</span>
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>

                    {/* Select Garment Type Icon Cards */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-black uppercase tracking-wider text-[#1E1B4B]/65">
                        {t.wizard.selectGarmentType}
                      </span>
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {GARMENT_TYPES.map((gt) => {
                          const tpl = GARMENT_TEMPLATES[gt];
                          const active = g.garmentType === gt;
                          const hasSaved = Boolean(
                            getSavedMeasurementForType(gt)
                          );
                          return (
                            <button
                              key={gt}
                              type="button"
                              onClick={() =>
                                updateGarment(g.id, (curr) => ({
                                  ...curr,
                                  garmentType: gt,
                                  editedSpecs: null,
                                  editedFitNotes: null,
                                }))
                              }
                              className={`min-h-[82px] min-w-[90px] shrink-0 flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2.5 py-2 text-center transition ${
                                active
                                  ? "border-[#EAB308] bg-[#6B1D2F] text-[#FAF7F0] shadow-xs"
                                  : "border-[#E7E0D2] bg-[#FAF7F0] text-[#1E1B4B]"
                              }`}
                            >
                              <GarmentIcon type={gt} className="h-6 w-6" />
                              <span className="text-[11px] font-extrabold leading-tight">
                                {lang === "te" ? tpl.labelTe : tpl.labelEn}
                                {hasSaved ? " ✓" : ""}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Inline Measurement Drawer */}
                    <div className="rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          updateGarment(g.id, (curr) => ({
                            ...curr,
                            measurementsExpanded: !curr.measurementsExpanded,
                          }))
                        }
                        className="min-h-[56px] w-full flex items-center justify-between px-3.5 text-sm font-extrabold text-[#6B1D2F]"
                      >
                        <span className="flex items-center gap-2">
                          <Ruler className="h-4 w-4" />
                          <span>
                            {t.wizard.editMeasurements} (
                            {Object.keys(activeSpecs).length})
                          </span>
                        </span>
                        {g.measurementsExpanded ? (
                          <ChevronUp className="h-5 w-5" />
                        ) : (
                          <ChevronDown className="h-5 w-5" />
                        )}
                      </button>

                      {g.measurementsExpanded && (
                        <div className="border-t border-[#E7E0D2] p-3 space-y-3">
                          <label className="flex min-h-[48px] cursor-pointer items-center justify-between rounded-xl border border-[#E7E0D2] bg-white px-3">
                            <span className="text-xs font-extrabold text-[#1E1B4B]">
                              {t.wizard.saveToProfile}
                            </span>
                            <input
                              type="checkbox"
                              checked={g.saveMeasurements}
                              onChange={(e) =>
                                updateGarment(g.id, (curr) => ({
                                  ...curr,
                                  saveMeasurements: e.target.checked,
                                }))
                              }
                              className="h-5 w-5 accent-[#6B1D2F]"
                            />
                          </label>

                          <MeasurementGrid
                            garmentType={g.garmentType}
                            specs={activeSpecs}
                            previousSpecs={previousSpecs}
                            fitNotes={activeFitNotes}
                            showBodyOutline={false}
                            onChangeSpecs={(nextSpecs) =>
                              updateGarment(g.id, (curr) => ({
                                ...curr,
                                editedSpecs: nextSpecs,
                              }))
                            }
                            onChangeFitNotes={(nextNotes) =>
                              updateGarment(g.id, (curr) => ({
                                ...curr,
                                editedFitNotes: nextNotes,
                              }))
                            }
                          />
                        </div>
                      )}
                    </div>

                    {/* Quantity Stepper */}
                    <div className="flex items-center justify-between rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] px-3.5 py-2">
                      <span className="text-sm font-extrabold text-[#1E1B4B]">
                        {t.wizard.quantity}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateGarment(g.id, (curr) => ({
                              ...curr,
                              quantity: Math.max(1, curr.quantity - 1),
                            }))
                          }
                          aria-label="Decrease quantity"
                          className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl bg-[#EAB308] text-[#1E1B4B] font-black active:scale-95"
                        >
                          <Minus className="h-5 w-5" />
                        </button>
                        <span className="min-w-[36px] text-center text-xl font-black tabular-nums text-[#1E1B4B]">
                          {g.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateGarment(g.id, (curr) => ({
                              ...curr,
                              quantity: curr.quantity + 1,
                            }))
                          }
                          aria-label="Increase quantity"
                          className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-xl bg-[#EAB308] text-[#1E1B4B] font-black active:scale-95"
                        >
                          <Plus className="h-5 w-5" />
                        </button>
                      </div>
                    </div>

                    {/* 3 Categorized Photo Action Tiles */}
                    <PhotoCapture
                      variant="categorized"
                      categorizedBlobs={g.photoBlobs}
                      onChangeCategorizedBlobs={(nextBlobs) =>
                        updateGarment(g.id, (curr) => ({
                          ...curr,
                          photoBlobs: nextBlobs,
                        }))
                      }
                    />

                    {/* Lining Toggle */}
                    <button
                      type="button"
                      onClick={() =>
                        updateGarment(g.id, (curr) => ({
                          ...curr,
                          liningIncluded: !curr.liningIncluded,
                        }))
                      }
                      className={`min-h-[56px] w-full flex items-center justify-between rounded-2xl border-2 px-4 font-extrabold transition ${
                        g.liningIncluded
                          ? "border-[#16A34A] bg-[#DCFCE7] text-[#15803D]"
                          : "border-[#E7E0D2] bg-[#FAF7F0] text-[#1E1B4B]"
                      }`}
                    >
                      <span>{t.orders.liningIncluded}</span>
                      {g.liningIncluded && <Check className="h-5 w-5" />}
                    </button>

                    {/* Notes + Voice Dictation */}
                    <div className="space-y-2">
                      <VoiceNoteButton
                        onTranscript={(text) =>
                          updateGarment(g.id, (curr) => ({
                            ...curr,
                            designNotes: curr.designNotes
                              ? `${curr.designNotes} ${text}`
                              : text,
                          }))
                        }
                      />
                      <textarea
                        rows={2}
                        value={g.designNotes}
                        onChange={(e) =>
                          updateGarment(g.id, (curr) => ({
                            ...curr,
                            designNotes: e.target.value,
                          }))
                        }
                        placeholder={t.wizard.notesPlaceholder}
                        className="min-h-[56px] w-full rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] p-3 text-base text-[#1E1B4B] focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
                      />
                    </div>

                    {/* Amount per item */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold text-[#1E1B4B]/70">
                        <span>{t.wizard.unitPrice}</span>
                        {itemSubtotal > 0 && (
                          <span className="font-black text-[#6B1D2F] tabular-nums">
                            {g.quantity} × ₹
                            {Number(g.unitPriceText || 0).toLocaleString(
                              "en-IN"
                            )}{" "}
                            = ₹{itemSubtotal.toLocaleString("en-IN")}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <IndianRupee className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-[#1E1B4B]/60" />
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          value={g.unitPriceText}
                          onChange={(e) =>
                            updateGarment(g.id, (curr) => ({
                              ...curr,
                              unitPriceText: e.target.value,
                            }))
                          }
                          placeholder={t.wizard.unitPrice}
                          className="min-h-[56px] w-full rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] pl-10 pr-4 text-xl font-black tabular-nums text-[#1E1B4B] focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={addGarmentCard}
              className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-[#6B1D2F] bg-white font-extrabold text-[#6B1D2F] active:scale-95"
            >
              <Plus className="h-5 w-5" />
              <span>{t.wizard.addGarmentBtn.replace(/^\+\s*/, "")}</span>
            </button>
          </div>
        )}

        {/* STEP 3: Schedule, Summary & Payment */}
        {step === 3 && (
          <div className="space-y-4">
            {/* Order Timeline Card */}
            <section className="register-card rounded-3xl p-4 space-y-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#6B1D2F]/10 text-[#6B1D2F]">
                  <Calendar className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-black text-[#1E1B4B]">
                    {t.wizard.orderTimeline}
                  </h3>
                  <p className="text-xs font-semibold text-[#1E1B4B]/60">
                    {t.wizard.startAndDueDates}
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-bold text-[#1E1B4B]/70 mb-1">
                  <span>{t.wizard.startDateLabel}</span>
                  <span className="tabular-nums font-extrabold text-[#6B1D2F]">
                    {formatDdMmYyyy(startDate)}
                  </span>
                </div>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="min-h-[56px] w-full rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] px-4 text-lg font-extrabold tabular-nums text-[#1E1B4B]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[#1E1B4B]/70">
                  <span>{t.wizard.dueDateLabel}</span>
                  <span className="tabular-nums font-extrabold text-[#6B1D2F]">
                    {formatDdMmYyyy(deliveryDate)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: t.wizard.plus3Days, date: getIstDatePlusDays(3) },
                    { label: t.wizard.plus1Week, date: getIstDatePlusDays(7) },
                    { label: t.wizard.thisFriday, date: getThisFridayIst() },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setDeliveryDate(chip.date)}
                      className={`min-h-[48px] rounded-xl border-2 px-2 text-xs font-extrabold transition ${
                        deliveryDate === chip.date
                          ? "border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0]"
                          : "border-[#E7E0D2] bg-[#FAF7F0] text-[#1E1B4B]"
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
                <input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="min-h-[56px] w-full rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] px-4 text-lg font-extrabold tabular-nums text-[#1E1B4B]"
                />
                <button
                  type="button"
                  onClick={() => setCalendarOpen(true)}
                  className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-[#6B1D2F]/35 bg-[#FAF7F0] px-4 text-sm font-extrabold text-[#6B1D2F] active:bg-[#EAB308]/25 transition"
                >
                  <CalendarDays className="h-5 w-5 shrink-0" />
                  <span>{t.calendar.checkAvailability}</span>
                </button>
              </div>
            </section>

            {/* Order Summary (Garment Breakdown) */}
            <section className="register-card rounded-3xl p-4 space-y-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#6B1D2F]/10 text-[#6B1D2F]">
                  <ListChecks className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-black text-[#1E1B4B]">
                    {t.wizard.orderSummary}
                  </h3>
                  <p className="text-xs font-semibold text-[#1E1B4B]/60">
                    {t.wizard.garmentBreakdown}
                  </p>
                </div>
              </div>

              <div className="text-[11px] font-black uppercase tracking-wider text-[#1E1B4B]/55">
                {t.wizard.lineItems}
              </div>

              <div className="divide-y divide-[#E7E0D2]">
                {garments.map((g) => {
                  const unitPrice = Math.max(0, Number(g.unitPriceText || 0));
                  const lineTotal = unitPrice * Math.max(1, g.quantity);
                  return (
                    <div
                      key={g.id}
                      className="flex items-start justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-[#1E1B4B]">
                          {t.targets[g.targetGroup]} -{" "}
                          {getGarmentLabel(g.garmentType, lang)}
                          {g.orderKind === "alteration" && (
                            <span className="ml-1.5 rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#92400E]">
                              {t.orderKinds.alteration}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#1E1B4B]/60 truncate">
                          {g.designNotes.trim() || t.wizard.noNotesProvided}
                        </p>
                      </div>
                      <div className="shrink-0 text-sm font-black text-[#1E1B4B] tabular-nums">
                        {g.quantity} × ₹{unitPrice.toLocaleString("en-IN")} = ₹
                        {lineTotal.toLocaleString("en-IN")}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* High-Contrast TOTAL Banner */}
              <div className="flex items-center justify-between rounded-2xl bg-[#6B1D2F] px-4 py-4 text-[#FAF7F0] shadow-xs">
                <span className="text-base font-black uppercase tracking-wider text-[#EAB308]">
                  {t.wizard.totalBanner}
                </span>
                <span className="text-3xl font-black tabular-nums">
                  ₹{grandTotal.toLocaleString("en-IN")}
                </span>
              </div>
            </section>

            {/* Payment Card */}
            <section className="register-card rounded-3xl p-4 space-y-3">
              <div className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
                {t.wizard.paymentHeading}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#1E1B4B]/70 mb-1">
                  {t.orders.advancePaid} (₹)
                </label>
                <div className="relative">
                  <IndianRupee className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-[#1E1B4B]/60" />
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={advanceText}
                    onChange={(e) => setAdvanceText(e.target.value)}
                    placeholder="0"
                    className="min-h-[56px] w-full rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] pl-10 pr-4 text-2xl font-black tabular-nums text-[#1E1B4B]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-[#FEF3C7]/75 px-4 py-3 border border-[#EAB308]">
                <span className="text-sm font-extrabold text-[#1E1B4B]">
                  {t.orders.balanceDue}
                </span>
                <span className="text-2xl font-black text-[#6B1D2F] tabular-nums">
                  ₹{balanceDue.toLocaleString("en-IN")}
                </span>
              </div>
            </section>
          </div>
        )}

        {errorMsg && (
          <p className="rounded-2xl bg-[#FEE2E2] p-3 text-sm font-bold text-[#DC2626]">
            {errorMsg}
          </p>
        )}
      </div>

      {/* Anchored Thumb-Zone Bottom CTA Bar */}
      <div className="fixed bottom-0 inset-x-0 z-30 border-t border-[#E2D9C8] bg-[#FAF7F0]/95 backdrop-blur-md px-4 py-3 pb-safe shadow-[0_-4px_16px_rgba(30,27,75,0.06)]">
        <div className="mx-auto max-w-xl flex gap-2.5">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((step - 1) as 1 | 2)}
              className="min-h-[56px] rounded-2xl border border-[#E2D9C8] bg-[#FFFDF9] px-5 font-extrabold text-[#1E1B4B]"
            >
              {t.wizard.back}
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={handleNext}
              className="min-h-[56px] flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] border border-[#CA8A04]/70 px-5 text-base font-black text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] active:translate-y-0.5 active:shadow-none transition"
            >
              <span>{t.wizard.next}</span>
              <ArrowRight className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveOrder}
              className="min-h-[56px] flex-1 flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] border border-[#CA8A04]/70 px-5 text-base font-black text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] active:translate-y-0.5 active:shadow-none transition disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Check className="h-5 w-5 stroke-[2.5]" />
              )}
              <span>{saving ? t.wizard.saving : t.wizard.done}</span>
            </button>
          )}
        </div>
      </div>

      {/* Pre-Order Delivery Calendar Checker */}
      <DeliveryCalendarModal
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        selectedDate={deliveryDate}
        onSelectDate={(pickedDate) => {
          setDeliveryDate(pickedDate);
          setCalendarOpen(false);
        }}
      />

      {/* Optional Full Add Customer Modal inside Step 1 */}
      {showFullCustomerModal && (
        <CustomerFormModal
          open={showFullCustomerModal}
          onClose={() => setShowFullCustomerModal(false)}
          onSaved={(created) => {
            setShowFullCustomerModal(false);
            setManualCustomer(created);
          }}
        />
      )}

      {/* Post-Save Order Created! Share Modal */}
      {shareState && (
        <OrderReceiptShareModal
          open={shareState.open}
          shopName={shareState.shopName}
          customerName={shareState.customerName}
          customerPhone={shareState.customerPhone}
          customerLanguage={shareState.customerLanguage}
          deliveryDate={shareState.deliveryDate}
          items={shareState.items}
          totalAmount={shareState.totalAmount}
          advancePaid={shareState.advancePaid}
          isOffline={shareState.isOffline}
          onSkip={() => {
            setShareState(null);
            router.replace("/today");
          }}
        />
      )}
    </div>
  );
}

export default function NewOrderPage() {
  return (
    <PinLockGate>
      <Suspense
        fallback={
          <div className="min-h-dvh bg-[#FAF7F0] flex items-center justify-center font-bold text-[#6B1D2F]">
            Loading...
          </div>
        }
      >
        <NewOrderWizardContent />
      </Suspense>
    </PinLockGate>
  );
}
