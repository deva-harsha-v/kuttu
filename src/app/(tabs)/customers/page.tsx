"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronRight,
  History,
  Keyboard,
  Loader2,
  Phone,
  Plus,
  RefreshCw,
  Search,
  User,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { CustomerRowSkeleton } from "@/components/Skeletons";
import { EmptyState } from "@/components/EmptyState";
import { createClient, formatSupabaseError } from "@/lib/supabase/client";
import type {
  Customer,
  Measurement,
  MeasurementSpecs,
  MeasurementVersion,
  Order,
} from "@/lib/supabase/types";
import {
  GARMENT_TEMPLATES,
  GARMENT_TYPES,
  getGarmentLabel,
  type GarmentType,
} from "@/config/garmentTemplates";
import { extractTenDigits, formatIndianPhoneDisplay } from "@/lib/phone";
import { getCloudinaryThumbnailUrl } from "@/lib/cloudinary";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { MeasurementGrid } from "@/components/MeasurementGrid";
import { CustomerFormModal } from "@/components/CustomerFormModal";
import { GarmentIcon } from "@/components/GarmentIcon";

export default function CustomersPage() {
  const { lang, t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);

  const searchRef = useRef<HTMLInputElement>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [numericMode, setNumericMode] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);

  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    null
  );
  const [activeGarment, setActiveGarment] = useState<GarmentType>("blouse");
  const [editedSpecs, setEditedSpecs] = useState<MeasurementSpecs | null>(null);
  const [editedFitNotes, setEditedFitNotes] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const {
    data: customers = [],
    isLoading,
    isError: customersIsError,
    error: customersError,
    refetch: refetchCustomers,
  } = useQuery<Customer[]>({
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

  const filteredCustomers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return customers;
    const digitsOnly = q.replace(/\D/g, "");
    return customers.filter((c) => {
      const nameMatch = c.name.toLowerCase().includes(q);
      const phoneMatch = digitsOnly
        ? c.phone.replace(/\D/g, "").includes(digitsOnly)
        : c.phone.includes(q);
      return nameMatch || phoneMatch;
    });
  }, [customers, searchTerm]);

  const { data: customerMeasurements = [] } = useQuery<Measurement[]>({
    queryKey: ["customer_measurements", selectedCustomer?.id],
    enabled: Boolean(selectedCustomer),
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

  const activeMeasurement = useMemo(
    () =>
      customerMeasurements.find((m) => m.garment_type === activeGarment) ??
      null,
    [customerMeasurements, activeGarment]
  );

  const draftSpecs = editedSpecs ?? activeMeasurement?.specs ?? {};
  const draftFitNotes = editedFitNotes ?? activeMeasurement?.fit_notes ?? "";

  const { data: versionHistory = [] } = useQuery<MeasurementVersion[]>({
    queryKey: ["measurement_versions", activeMeasurement?.id],
    enabled: Boolean(activeMeasurement?.id),
    queryFn: async () => {
      if (!activeMeasurement) return [];
      const { data, error } = await supabase
        .from("measurement_versions")
        .select("*")
        .eq("measurement_id", activeMeasurement.id)
        .order("valid_until", { ascending: false })
        .limit(10);
      if (error) throw error;
      return (data || []) as MeasurementVersion[];
    },
  });

  const { data: customerOrders = [] } = useQuery<Order[]>({
    queryKey: ["customer_orders", selectedCustomer?.id],
    enabled: Boolean(selectedCustomer),
    queryFn: async () => {
      if (!selectedCustomer) return [];
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .eq("customer_id", selectedCustomer.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data || []) as Order[];
    },
  });

  const saveMeasurementsMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCustomer) return;
      const { error } = await supabase.from("measurements").upsert(
        {
          shop_id: selectedCustomer.shop_id,
          customer_id: selectedCustomer.id,
          garment_type: activeGarment,
          specs: draftSpecs,
          fit_notes: draftFitNotes.trim() || null,
        },
        { onConflict: "customer_id,garment_type" }
      );
      if (error) throw error;
    },
    onMutate: () => {
      setSaveError(null);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["customer_measurements", selectedCustomer?.id],
      });
      void queryClient.invalidateQueries({
        queryKey: ["measurement_versions", activeMeasurement?.id],
      });
      setEditedSpecs(null);
      setEditedFitNotes(null);
      setSaveNotice(t.customers.savedSuccess);
      setTimeout(() => setSaveNotice(null), 2500);
    },
    onError: (err) => {
      setSaveError(formatSupabaseError(err, t.common.error));
    },
  });

  const toggleKeyboardMode = () => {
    setNumericMode((prev) => !prev);
    setTimeout(() => searchRef.current?.focus(), 20);
  };

  return (
    <div className="px-4 pt-4 pb-6 space-y-4">
      <header className="flex items-center justify-between gap-2 border-b border-[#E2D9C8] pb-3">
        <h1 className="border-l-4 border-[#6B1D2F] pl-2.5 text-2xl font-black tracking-tight text-[#6B1D2F]">
          {t.customers.title}
        </h1>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="min-h-[48px] inline-flex items-center gap-1.5 rounded-xl bg-[#EAB308] border border-[#CA8A04]/70 px-3.5 text-sm font-extrabold text-[#1E1B4B] shadow-[0_2px_0_#CA8A04] active:translate-y-0.5 active:shadow-none transition"
        >
          <UserPlus className="h-4 w-4" />
          <span>{t.customers.addCustomer}</span>
        </button>
      </header>

      {/* Search Bar with numeric/text toggle */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-[#1E1B4B]/45" />
          <input
            ref={searchRef}
            type={numericMode ? "tel" : "text"}
            inputMode={numericMode ? "numeric" : "text"}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              numericMode
                ? t.customers.searchPlaceholder
                : t.customers.searchNamePlaceholder
            }
            className="min-h-[56px] w-full rounded-2xl border border-[#E2D9C8] bg-[#FFFDF9] pl-11 pr-10 text-lg font-bold tabular-nums text-[#1E1B4B] shadow-2xs focus:border-2 focus:border-[#6B1D2F] focus:outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#1E1B4B]/50"
              aria-label="Clear search"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={toggleKeyboardMode}
          className="register-card min-h-[56px] min-w-[64px] flex flex-col items-center justify-center rounded-2xl px-2 text-xs font-extrabold text-[#6B1D2F] active:scale-95"
        >
          <Keyboard className="h-4 w-4 mb-0.5" />
          <span>
            {numericMode
              ? t.customers.switchToText
              : t.customers.switchToNum}
          </span>
        </button>
      </div>

      {/* Customer List */}
      {isLoading ? (
        <CustomerRowSkeleton count={4} />
      ) : customersIsError ? (
        <div className="rounded-2xl border border-[#DC2626]/40 bg-[#FEE2E2] p-4 space-y-2.5 text-xs font-bold text-[#B91C1C]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{formatSupabaseError(customersError, t.common.error)}</span>
          </div>
          <button
            type="button"
            onClick={() => void refetchCustomers()}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#6B1D2F] px-3.5 text-xs font-extrabold text-[#FAF7F0]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{t.calendar.retry}</span>
          </button>
        </div>
      ) : filteredCustomers.length === 0 ? (
        <EmptyState
          lang={lang}
          icon={<Users className="h-7 w-7 text-[#6B1D2F]" />}
          titleEn="No customer found"
          titleTe="కస్టమర్ కనుగొనబడలేదు"
          subtitleEn={
            searchTerm.trim()
              ? `Add "${searchTerm.trim()}" as a new customer in one tap.`
              : "Add your regular customers to save their measurements."
          }
          subtitleTe={
            searchTerm.trim()
              ? `"${searchTerm.trim()}" ను కొత్త కస్టమర్‌గా చేర్చండి.`
              : "కొలతలను సేవ్ చేయడానికి మీ కస్టమర్లను చేర్చండి."
          }
          actionLabel={t.customers.addCustomer}
          actionIcon={<UserPlus className="h-5 w-5" />}
          onAction={() => setShowAddModal(true)}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredCustomers.map((c) => {
            const avatarUrl = c.avatar_public_id
              ? getCloudinaryThumbnailUrl(c.avatar_public_id, 120)
              : "";
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedCustomer(c);
                  setEditedSpecs(null);
                  setEditedFitNotes(null);
                  setSaveNotice(null);
                }}
                className="register-card min-h-[64px] w-full flex items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left active:bg-[#FAF7F0] transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-[#E2D9C8] bg-[#FAF7F0] flex items-center justify-center">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarUrl}
                        alt={c.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <User className="h-5 w-5 text-[#6B1D2F]/60" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-lg font-extrabold text-[#1E1B4B]">
                        {c.name}
                      </span>
                      <span className="rounded-md bg-[#F3EDE0] px-1.5 py-0.5 text-[10px] font-black text-[#6B1D2F] uppercase">
                        {c.preferred_language === "en" ? "EN" : "తె"}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-[#6B1D2F] tabular-nums">
                      <Phone className="h-3.5 w-3.5" />
                      <span>{formatIndianPhoneDisplay(c.phone)}</span>
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-[#1E1B4B]/40" />
              </button>
            );
          })}
        </div>
      )}

      {/* Enhanced Add Customer Modal */}
      {showAddModal && (
        <CustomerFormModal
          open={showAddModal}
          initialName={/^\d+$/.test(searchTerm.trim()) ? "" : searchTerm.trim()}
          initialPhone={
            /^\d+$/.test(searchTerm.trim())
              ? extractTenDigits(searchTerm.trim())
              : ""
          }
          onClose={() => setShowAddModal(false)}
          onSaved={(created) => {
            setShowAddModal(false);
            setSelectedCustomer(created);
            setActiveGarment("blouse");
            setEditedSpecs(null);
            setEditedFitNotes(null);
            setSaveNotice(null);
          }}
        />
      )}

      {/* Customer Detail Sheet */}
      {selectedCustomer && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 overflow-y-auto bg-[#FAF7F0]"
        >
          <div className="mx-auto max-w-xl px-4 pt-4 pb-12 space-y-5">
            <div className="flex items-start justify-between gap-2 border-b-2 border-[#E7E0D2] pb-3">
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-[#6B1D2F] bg-white flex items-center justify-center">
                  {selectedCustomer.avatar_public_id ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={getCloudinaryThumbnailUrl(
                        selectedCustomer.avatar_public_id,
                        140
                      )}
                      alt={selectedCustomer.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <User className="h-7 w-7 text-[#6B1D2F]" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-2xl font-black text-[#6B1D2F]">
                      {selectedCustomer.name}
                    </h2>
                    <span className="rounded-lg bg-[#EAB308]/30 px-2 py-0.5 text-xs font-extrabold text-[#1E1B4B]">
                      {selectedCustomer.preferred_language === "en"
                        ? "English"
                        : "తెలుగు"}
                    </span>
                  </div>
                  <a
                    href={`tel:${selectedCustomer.phone}`}
                    className="mt-0.5 inline-flex items-center gap-1.5 text-base font-bold text-[#1E1B4B] tabular-nums"
                  >
                    <Phone className="h-4 w-4 text-[#6B1D2F]" />
                    {formatIndianPhoneDisplay(selectedCustomer.phone)}
                  </a>
                  {selectedCustomer.notes && (
                    <p className="mt-1 text-xs font-medium text-[#1E1B4B]/70">
                      {selectedCustomer.notes}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-2xl border-2 border-[#E7E0D2] bg-white text-[#1E1B4B]"
                aria-label={t.common.close}
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            {/* Quick Start New Order for this customer */}
            <button
              type="button"
              onClick={() => {
                const cid = selectedCustomer.id;
                setSelectedCustomer(null);
                router.push(`/order/new?customerId=${cid}`);
              }}
              className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] px-4 text-base font-extrabold text-[#1E1B4B] shadow-xs active:scale-95"
            >
              <Plus className="h-5 w-5" />
              <span>{t.nav.newOrder}</span>
            </button>

            {/* 11 Garment Tabs */}
            <section className="space-y-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#6B1D2F]">
                {t.customers.measurements}
              </h3>

              <div className="flex gap-2 overflow-x-auto pb-1">
                {GARMENT_TYPES.map((gt) => {
                  const tpl = GARMENT_TEMPLATES[gt];
                  const hasSaved = customerMeasurements.some(
                    (m) => m.garment_type === gt
                  );
                  const active = activeGarment === gt;
                  return (
                    <button
                      key={gt}
                      type="button"
                      onClick={() => {
                        setActiveGarment(gt);
                        setEditedSpecs(null);
                        setEditedFitNotes(null);
                        setSaveNotice(null);
                      }}
                      className={`min-h-[70px] min-w-[84px] shrink-0 flex flex-col items-center justify-center gap-1 rounded-2xl px-3 py-2 text-xs font-extrabold transition ${
                        active
                          ? "border-2 border-[#EAB308] bg-[#6B1D2F] text-[#FAF7F0] shadow-xs"
                          : "border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B]"
                      }`}
                    >
                      <GarmentIcon type={gt} className="h-5 w-5" />
                      <span className="leading-tight text-center">
                        {lang === "te" ? tpl.labelTe : tpl.labelEn}
                        {hasSaved ? " ✓" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>

              <MeasurementGrid
                garmentType={activeGarment}
                specs={draftSpecs}
                previousSpecs={activeMeasurement?.specs || {}}
                fitNotes={draftFitNotes}
                onChangeSpecs={setEditedSpecs}
                onChangeFitNotes={setEditedFitNotes}
              />

              <button
                type="button"
                disabled={saveMeasurementsMutation.isPending}
                onClick={() => saveMeasurementsMutation.mutate()}
                className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#6B1D2F] px-4 text-base font-extrabold text-[#FAF7F0] active:scale-95 disabled:opacity-60"
              >
                {saveMeasurementsMutation.isPending && (
                  <Loader2 className="h-5 w-5 animate-spin" />
                )}
                <span>
                  {saveMeasurementsMutation.isPending
                    ? t.common.loading
                    : t.customers.saveMeasurements}
                </span>
              </button>

              {saveNotice && (
                <p className="rounded-xl bg-[#DCFCE7] p-3 text-center text-sm font-bold text-[#15803D]">
                  {saveNotice}
                </p>
              )}
              {saveError && (
                <p className="rounded-xl bg-[#FEE2E2] p-3 text-center text-sm font-bold text-[#DC2626]">
                  {saveError}
                </p>
              )}
            </section>

            {/* Past Fit History */}
            {versionHistory.length > 0 && (
              <section className="register-card space-y-2 rounded-2xl p-4">
                <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-[#6B1D2F]">
                  <History className="h-4 w-4" />
                  <span>{t.customers.pastVersions}</span>
                </div>
                <div className="divide-y divide-[#E7E0D2]">
                  {versionHistory.map((v) => (
                    <div key={v.id} className="py-2.5 text-xs space-y-1">
                      <div className="font-bold text-[#1E1B4B]/60 tabular-nums">
                        {new Date(v.valid_until).toLocaleDateString("en-IN")}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(v.specs || {}).map(([k, val]) => (
                          <span
                            key={k}
                            className="rounded-md bg-[#FAF7F0] px-2 py-0.5 font-semibold text-[#1E1B4B] tabular-nums"
                          >
                            {k}: {String(val)}&Prime;
                          </span>
                        ))}
                      </div>
                      {v.fit_notes && (
                        <p className="italic text-[#1E1B4B]/75">{v.fit_notes}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Order History */}
            <section className="space-y-2">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#6B1D2F]">
                {t.customers.orderHistory}
              </h3>
              {customerOrders.length === 0 ? (
                <p className="rounded-2xl border border-[#E7E0D2] bg-white p-4 text-sm text-[#1E1B4B]/60">
                  No orders yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {customerOrders.map((ord) => (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(null);
                        router.push(`/orders?id=${ord.id}`);
                      }}
                      className="register-card min-h-[56px] w-full flex items-center justify-between rounded-2xl px-4 py-3 text-left active:bg-[#FAF7F0] transition"
                    >
                      <div>
                        <span className="font-extrabold text-[#6B1D2F] tabular-nums">
                          #{ord.order_number}
                        </span>{" "}
                        <span className="font-bold text-[#1E1B4B]">
                          {getGarmentLabel(ord.garment_type, lang)}
                        </span>
                        <div className="text-xs font-semibold text-[#1E1B4B]/60 tabular-nums">
                          {ord.delivery_date} • {t.status[ord.status]}
                        </div>
                      </div>
                      <span className="font-extrabold text-[#1E1B4B] tabular-nums">
                        ₹{Number(ord.total_amount).toFixed(0)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
