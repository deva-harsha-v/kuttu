"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
  Contact,
  Loader2,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  pickValidationMessage,
  validateCustomerInput,
  validateIndianPhoneInput,
} from "@/lib/validation";
import { createClient, formatSupabaseError } from "@/lib/supabase/client";
import type {
  Customer,
  CustomerLanguage,
  MeasurementSpecs,
  TargetGroup,
} from "@/lib/supabase/types";
import {
  GARMENT_TEMPLATES,
  GARMENT_TYPES,
  type GarmentType,
} from "@/config/garmentTemplates";
import { extractTenDigits } from "@/lib/phone";
import {
  getCloudinaryThumbnailUrl,
  uploadCompressedBlobToCloudinary,
} from "@/lib/cloudinary";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { PhotoCapture } from "@/components/PhotoCapture";
import { GarmentIcon, TargetGroupIcon } from "@/components/GarmentIcon";
import { MeasurementGrid } from "@/components/MeasurementGrid";

interface MeasurementBlock {
  id: string;
  targetGroup: TargetGroup;
  garmentType: GarmentType;
  specs: MeasurementSpecs;
  fitNotes: string;
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: ("name" | "tel")[],
      options?: { multiple?: boolean }
    ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
}

interface CustomerFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (customer: Customer) => void;
  initialName?: string;
  initialPhone?: string;
}

export function CustomerFormModal({
  open,
  onClose,
  onSaved,
  initialName = "",
  initialPhone = "",
}: CustomerFormModalProps) {
  const { lang, t } = useI18n();
  const queryClient = useQueryClient();
  const supabase = useMemo(() => createClient(), []);

  const [avatarBlob, setAvatarBlob] = useState<Blob | null>(null);
  const [name, setName] = useState(initialName);
  const [phoneDigits, setPhoneDigits] = useState(() =>
    extractTenDigits(initialPhone)
  );
  const [preferredLanguage, setPreferredLanguage] =
    useState<CustomerLanguage>("te");
  const [contactHint, setContactHint] = useState<string | null>(null);

  const [measurementsExpanded, setMeasurementsExpanded] = useState(false);
  const [blocks, setBlocks] = useState<MeasurementBlock[]>([
    {
      id: "m-1",
      targetGroup: "women",
      garmentType: "blouse",
      specs: {},
      fitNotes: "",
    },
  ]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleImportContact = async () => {
    setContactHint(null);
    const nav = navigator as NavigatorWithContacts;
    if (!nav.contacts || typeof nav.contacts.select !== "function") {
      setContactHint(t.customers.contactsUnsupported);
      return;
    }

    try {
      const picked = await nav.contacts.select(["name", "tel"], {
        multiple: false,
      });
      if (picked && picked.length > 0) {
        const contact = picked[0];
        if (contact.name?.[0]) {
          setName(contact.name[0].trim());
        }
        if (contact.tel?.[0]) {
          const digits = extractTenDigits(contact.tel[0]);
          if (digits) setPhoneDigits(digits);
        }
      }
    } catch {
      setContactHint(t.customers.contactsUnsupported);
    }
  };

  const addAnotherGarmentBlock = () => {
    const usedTypes = new Set(blocks.map((b) => b.garmentType));
    const nextType =
      GARMENT_TYPES.find((gt) => !usedTypes.has(gt)) ?? "kurta";
    setBlocks((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}-${prev.length + 1}`,
        targetGroup: "women",
        garmentType: nextType,
        specs: {},
        fitNotes: "",
      },
    ]);
  };

  const updateBlock = (
    id: string,
    updater: (block: MeasurementBlock) => MeasurementBlock
  ) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? updater(b) : b)));
  };

  const removeBlock = (id: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      setErrorMsg(null);
      const { normalizedPhone, error: valError } = validateCustomerInput({
        name,
        phoneDigits,
      });
      if (valError || !normalizedPhone) {
        throw new Error(
          valError
            ? pickValidationMessage(valError, lang)
            : t.common.invalidPhone
        );
      }
      const normalized = normalizedPhone;

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const { data: profile } = await supabase
        .from("profiles")
        .select("shop_id")
        .eq("id", user.id)
        .maybeSingle();

      let shopId = profile?.shop_id ?? null;
      if (!shopId) {
        const { data: ensuredShopId, error: ensureErr } = await supabase.rpc(
          "ensure_shop_profile"
        );
        if (ensureErr || !ensuredShopId) {
          throw new Error(
            ensureErr?.message ||
              "Shop profile missing. Please run 0005_ensure_shop_profile.sql in Supabase."
          );
        }
        shopId = ensuredShopId;
      }

      let avatarPublicId: string | null = null;
      if (avatarBlob && navigator.onLine) {
        try {
          avatarPublicId = await uploadCompressedBlobToCloudinary(avatarBlob);
        } catch {
          avatarPublicId = null;
        }
      }

      const { data: customer, error: custErr } = await supabase
        .from("customers")
        .upsert(
          {
            shop_id: shopId,
            name: name.trim(),
            phone: normalized,
            preferred_language: preferredLanguage,
            ...(avatarPublicId ? { avatar_public_id: avatarPublicId } : {}),
          },
          { onConflict: "shop_id,phone" }
        )
        .select("*")
        .single();

      if (custErr || !customer) {
        throw new Error(custErr?.message || "Failed to save customer");
      }

      if (measurementsExpanded) {
        for (const blk of blocks) {
          const hasValues =
            Object.keys(blk.specs).length > 0 || blk.fitNotes.trim().length > 0;
          if (!hasValues) continue;
          const { error: measErr } = await supabase
            .from("measurements")
            .upsert(
              {
                shop_id: shopId,
                customer_id: customer.id,
                garment_type: blk.garmentType,
                specs: blk.specs,
                fit_notes: blk.fitNotes.trim() || null,
              },
              { onConflict: "customer_id,garment_type" }
            );
          if (measErr) throw new Error(measErr.message);
        }
      }

      return customer as Customer;
    },
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({
        queryKey: ["customer_measurements", created.id],
      });
      onSaved(created);
    },
    onError: (err) => {
      setErrorMsg(formatSupabaseError(err, t.common.error));
    },
  });

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 overflow-y-auto register-paper"
    >
      <div className="tape-rule" />
      <div className="mx-auto max-w-xl px-4 pt-4 pb-28 space-y-4">
        {/* Header */}
        <header className="flex items-center justify-between border-b border-[#E2D9C8] pb-3">
          <h2 className="border-l-4 border-[#6B1D2F] pl-2.5 text-xl font-black text-[#6B1D2F]">
            {t.customers.addTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-2xl border border-[#E2D9C8] bg-[#FFFDF9] text-[#1E1B4B]"
          >
            <X className="h-6 w-6" />
          </button>
        </header>

        {/* Circular Profile Photo Avatar */}
        <div className="py-1">
          <PhotoCapture
            variant="avatar"
            avatarBlob={avatarBlob}
            existingAvatarUrl={
              avatarBlob ? null : getCloudinaryThumbnailUrl("", 200)
            }
            onChangeAvatarBlob={setAvatarBlob}
          />
        </div>

        {/* Contact Details Card */}
        <section className="register-card rounded-3xl p-4 space-y-3.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-[#6B1D2F]">
            {t.customers.contactDetails}
          </h3>

          <button
            type="button"
            onClick={handleImportContact}
            className="min-h-[56px] inline-flex items-center gap-2.5 rounded-2xl border border-[#6B1D2F]/35 bg-[#FAF7F0] px-4 text-sm font-extrabold text-[#6B1D2F] active:bg-[#EAB308]/25 transition"
          >
            <Contact className="h-5 w-5" />
            <span>{t.customers.importContacts}</span>
          </button>

          {contactHint && (
            <p className="rounded-xl bg-[#FEF3C7] px-3 py-2 text-xs font-semibold text-[#92400E]">
              {contactHint}
            </p>
          )}

          <div>
            <label className="block text-xs font-bold uppercase text-[#1E1B4B]/70 mb-1">
              {t.customers.name} *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Lakshmi Devi"
              className="min-h-[56px] w-full rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] px-4 text-base font-bold text-[#1E1B4B] focus:border-2 focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-[#1E1B4B]/70 mb-1">
              {t.customers.phone} *
            </label>
            <div className="flex items-center rounded-2xl border border-[#E2D9C8] bg-[#FAF7F0] px-3.5 focus-within:border-2 focus-within:border-[#6B1D2F] focus-within:bg-white">
              <span className="pr-2.5 border-r border-[#E7E0D2] text-base font-extrabold text-[#6B1D2F] tabular-nums">
                +91
              </span>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={phoneDigits}
                onChange={(e) => {
                  setPhoneDigits(extractTenDigits(e.target.value));
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="9876543210"
                className="min-h-[56px] w-full bg-transparent pl-3 text-lg font-extrabold tabular-nums text-[#1E1B4B] focus:outline-none"
              />
            </div>
            {phoneDigits.length === 10 &&
              validateIndianPhoneInput(phoneDigits).error && (
                <p className="mt-1 text-xs font-bold text-[#DC2626]">
                  {pickValidationMessage(
                    validateIndianPhoneInput(phoneDigits).error!,
                    lang
                  )}
                </p>
              )}
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-[#1E1B4B]/70 mb-1">
              {t.customers.language}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPreferredLanguage("te")}
                className={`min-h-[56px] rounded-2xl border-2 font-extrabold transition ${
                  preferredLanguage === "te"
                    ? "border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0]"
                    : "border-[#E7E0D2] bg-[#FAF7F0] text-[#1E1B4B]"
                }`}
              >
                తెలుగు (Telugu)
              </button>
              <button
                type="button"
                onClick={() => setPreferredLanguage("en")}
                className={`min-h-[56px] rounded-2xl border-2 font-extrabold transition ${
                  preferredLanguage === "en"
                    ? "border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0]"
                    : "border-[#E7E0D2] bg-[#FAF7F0] text-[#1E1B4B]"
                }`}
              >
                English
              </button>
            </div>
          </div>
        </section>

        {/* Measurement Details Accordion */}
        <section className="rounded-3xl border-2 border-[#E7E0D2] bg-white p-4 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-wider text-[#6B1D2F]">
              {t.customers.measurementDetails}
            </h3>
            <button
              type="button"
              onClick={() => setMeasurementsExpanded((prev) => !prev)}
              className="flex items-center gap-1 text-xs font-extrabold text-[#6B1D2F]"
            >
              <SlidersHorizontal className="h-4 w-4" />
              {measurementsExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>

          {!measurementsExpanded ? (
            <div className="space-y-3">
              <div className="rounded-2xl border-2 border-dashed border-[#E7E0D2] bg-[#FAF7F0] px-4 py-6 text-center text-sm font-semibold text-[#1E1B4B]/70">
                {t.customers.noMeasurementsAdded}
              </div>
              <button
                type="button"
                onClick={() => setMeasurementsExpanded(true)}
                className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-[#6B1D2F] bg-white font-extrabold text-[#6B1D2F] active:bg-[#6B1D2F]/5"
              >
                <Plus className="h-5 w-5" />
                <span>
                  {t.customers.addMeasurements.replace(/^\+\s*/, "")}
                </span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {blocks.map((blk, idx) => {
                const tpl = GARMENT_TEMPLATES[blk.garmentType];
                return (
                  <div
                    key={blk.id}
                    className="rounded-2xl border-2 border-[#E7E0D2] bg-[#FAF7F0] p-3.5 space-y-3.5"
                  >
                    <div className="flex items-center justify-between border-b border-[#E7E0D2] pb-2">
                      <span className="text-sm font-black text-[#6B1D2F]">
                        {t.targets[blk.targetGroup]} —{" "}
                        {lang === "te" ? tpl.labelTe : tpl.labelEn}
                      </span>
                      {blocks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeBlock(blk.id)}
                          aria-label={`Remove garment ${idx + 1}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#DC2626] hover:bg-[#FEE2E2]"
                        >
                          <Trash2 className="h-5 w-5" />
                        </button>
                      )}
                    </div>

                    {/* Who is this for? */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-black uppercase tracking-wider text-[#1E1B4B]/65">
                        {t.customers.whoIsThisFor}
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(["women", "men", "kids"] as TargetGroup[]).map(
                          (tg) => {
                            const active = blk.targetGroup === tg;
                            return (
                              <button
                                key={tg}
                                type="button"
                                onClick={() =>
                                  updateBlock(blk.id, (curr) => ({
                                    ...curr,
                                    targetGroup: tg,
                                  }))
                                }
                                className={`min-h-[56px] flex flex-col items-center justify-center gap-1 rounded-2xl border-2 px-2 py-2 text-xs font-extrabold transition ${
                                  active
                                    ? "border-[#6B1D2F] bg-[#6B1D2F] text-[#FAF7F0]"
                                    : "border-[#E7E0D2] bg-white text-[#1E1B4B]"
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

                    {/* Garment Type Icon Cards */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-black uppercase tracking-wider text-[#1E1B4B]/65">
                        {t.customers.garmentType}
                      </span>
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {GARMENT_TYPES.map((gt) => {
                          const gTpl = GARMENT_TEMPLATES[gt];
                          const active = blk.garmentType === gt;
                          return (
                            <button
                              key={gt}
                              type="button"
                              onClick={() =>
                                updateBlock(blk.id, (curr) => ({
                                  ...curr,
                                  garmentType: gt,
                                  specs: {},
                                }))
                              }
                              className={`min-h-[82px] min-w-[90px] shrink-0 flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 px-2.5 py-2 text-center transition ${
                                active
                                  ? "border-[#EAB308] bg-[#6B1D2F] text-[#FAF7F0] shadow-xs"
                                  : "border-[#E7E0D2] bg-white text-[#1E1B4B]"
                              }`}
                            >
                              <GarmentIcon type={gt} className="h-6 w-6" />
                              <span className="text-[11px] font-extrabold leading-tight">
                                {lang === "te" ? gTpl.labelTe : gTpl.labelEn}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <MeasurementGrid
                      garmentType={blk.garmentType}
                      specs={blk.specs}
                      fitNotes={blk.fitNotes}
                      showBodyOutline={false}
                      onChangeSpecs={(nextSpecs) =>
                        updateBlock(blk.id, (curr) => ({
                          ...curr,
                          specs: nextSpecs,
                        }))
                      }
                      onChangeFitNotes={(nextNotes) =>
                        updateBlock(blk.id, (curr) => ({
                          ...curr,
                          fitNotes: nextNotes,
                        }))
                      }
                    />
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addAnotherGarmentBlock}
                className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl border-2 border-[#6B1D2F] bg-white font-extrabold text-[#6B1D2F] active:bg-[#6B1D2F]/5"
              >
                <Plus className="h-5 w-5" />
                <span>
                  {t.customers.addAnotherGarment.replace(/^\+\s*/, "")}
                </span>
              </button>
            </div>
          )}
        </section>

        {errorMsg && (
          <p className="rounded-2xl bg-[#FEE2E2] p-3.5 text-sm font-bold text-[#DC2626]">
            {errorMsg}
          </p>
        )}
      </div>

      {/* Anchored Save CTA */}
      <div className="fixed bottom-0 inset-x-0 z-50 border-t-2 border-[#E7E0D2] bg-[#FAF7F0]/95 backdrop-blur-md px-4 py-3 pb-safe">
        <div className="mx-auto max-w-xl">
          <button
            type="button"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            className="min-h-[56px] w-full flex items-center justify-center gap-2 rounded-2xl bg-[#EAB308] text-lg font-black text-[#1E1B4B] shadow-sm active:scale-95 disabled:opacity-60"
          >
            {saveMutation.isPending && (
              <Loader2 className="h-5 w-5 animate-spin" />
            )}
            <span>
              {saveMutation.isPending
                ? t.common.loading
                : t.customers.saveCustomer}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
