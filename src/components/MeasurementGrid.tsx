"use client";

import React, { useId, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import {
  GARMENT_TEMPLATES,
  type BodyZone,
  type GarmentType,
  type MeasurementFieldDef,
} from "@/config/garmentTemplates";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { MeasurementSpecs } from "@/lib/supabase/types";

interface MeasurementGridProps {
  garmentType: GarmentType;
  specs: MeasurementSpecs;
  previousSpecs?: MeasurementSpecs;
  fitNotes?: string;
  onChangeSpecs: (next: MeasurementSpecs) => void;
  onChangeFitNotes?: (next: string) => void;
  readOnly?: boolean;
  showBodyOutline?: boolean;
}

const FRACTIONS = [
  { label: "¼", suffix: ".25" },
  { label: "½", suffix: ".5" },
  { label: "¾", suffix: ".75" },
];

function applyFraction(raw: string, suffix: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return `0${suffix}`;
  const base = cleaned.split(".")[0] || "0";
  return `${base}${suffix}`;
}

function BodyOutlineSVG({ activeZone }: { activeZone: BodyZone | null }) {
  const activeColor = "#EAB308";
  const strokeMain = "#6B1D2F";
  const highlight = (zone: BodyZone) =>
    activeZone === zone ? activeColor : "transparent";
  const strokeHighlight = (zone: BodyZone) =>
    activeZone === zone ? "#1E1B4B" : strokeMain;

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E7E0D2] bg-white p-3">
      <svg
        viewBox="0 0 180 240"
        className="h-40 w-32"
        role="img"
        aria-label="Garment measurement guide"
      >
        <circle
          cx="90"
          cy="24"
          r="14"
          fill="#FAF7F0"
          stroke={strokeMain}
          strokeWidth="2"
        />
        <path
          d="M78 44 Q90 60 102 44"
          fill="none"
          stroke={
            activeZone === "neck_front" || activeZone === "neck_back"
              ? activeColor
              : strokeMain
          }
          strokeWidth={
            activeZone === "neck_front" || activeZone === "neck_back" ? 5 : 2.5
          }
        />
        <line
          x1="44"
          y1="52"
          x2="136"
          y2="52"
          stroke={activeZone === "shoulder" ? activeColor : strokeMain}
          strokeWidth={activeZone === "shoulder" ? 6 : 2.5}
          strokeLinecap="round"
        />
        <path
          d="M44 52 L56 105 L62 140 L48 210 L132 210 L118 140 L124 105 L136 52 Z"
          fill="#FAF7F0"
          stroke={strokeMain}
          strokeWidth="2"
        />
        <path
          d="M44 52 L22 98 L38 106 L52 72"
          fill={highlight("sleeve")}
          stroke={strokeHighlight("sleeve")}
          strokeWidth={activeZone === "sleeve" ? 3 : 2}
        />
        <path
          d="M136 52 L158 98 L142 106 L128 72"
          fill={highlight("sleeve")}
          stroke={strokeHighlight("sleeve")}
          strokeWidth={activeZone === "sleeve" ? 3 : 2}
        />
        <circle
          cx="54"
          cy="72"
          r="9"
          fill={highlight("armhole")}
          stroke={activeZone === "armhole" ? "#1E1B4B" : "transparent"}
          strokeWidth="2"
        />
        <circle
          cx="126"
          cy="72"
          r="9"
          fill={highlight("armhole")}
          stroke={activeZone === "armhole" ? "#1E1B4B" : "transparent"}
          strokeWidth="2"
        />
        <line
          x1="52"
          y1="84"
          x2="128"
          y2="84"
          stroke={activeZone === "chest" ? activeColor : "#E7E0D2"}
          strokeWidth={activeZone === "chest" ? 6 : 2}
          strokeDasharray={activeZone === "chest" ? undefined : "4 3"}
        />
        <circle
          cx="76"
          cy="94"
          r="5"
          fill={highlight("dot_point")}
          stroke={activeZone === "dot_point" ? "#1E1B4B" : "transparent"}
          strokeWidth="2"
        />
        <circle
          cx="104"
          cy="94"
          r="5"
          fill={highlight("dot_point")}
          stroke={activeZone === "dot_point" ? "#1E1B4B" : "transparent"}
          strokeWidth="2"
        />
        <line
          x1="58"
          y1="112"
          x2="122"
          y2="112"
          stroke={activeZone === "waist" ? activeColor : "#E7E0D2"}
          strokeWidth={activeZone === "waist" ? 6 : 2}
          strokeDasharray={activeZone === "waist" ? undefined : "4 3"}
        />
        <line
          x1="56"
          y1="142"
          x2="124"
          y2="142"
          stroke={activeZone === "hip" ? activeColor : "#E7E0D2"}
          strokeWidth={activeZone === "hip" ? 6 : 2}
          strokeDasharray={activeZone === "hip" ? undefined : "4 3"}
        />
        <line
          x1="120"
          y1="140"
          x2="128"
          y2="188"
          stroke={activeZone === "slit" ? activeColor : "transparent"}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <line
          x1="90"
          y1="48"
          x2="90"
          y2="210"
          stroke={
            activeZone === "length" || activeZone === "bottom"
              ? activeColor
              : "transparent"
          }
          strokeWidth="5"
          strokeLinecap="round"
        />
      </svg>
      <span className="mt-1 text-[11px] font-bold uppercase tracking-wider text-[#6B1D2F]">
        {activeZone ? activeZone.replace("_", " ") : "Guide"}
      </span>
    </div>
  );
}

export function MeasurementGrid({
  garmentType,
  specs,
  previousSpecs = {},
  fitNotes = "",
  onChangeSpecs,
  onChangeFitNotes,
  readOnly = false,
  showBodyOutline = true,
}: MeasurementGridProps) {
  const { lang, t } = useI18n();
  const instanceId = useId();
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [showAdditional, setShowAdditional] = useState(false);

  const template = GARMENT_TEMPLATES[garmentType] || GARMENT_TEMPLATES.blouse;
  const primaryFields = template.fields.filter((f) => !f.additional);
  const additionalFields = template.fields.filter((f) => f.additional);
  const activeField = template.fields.find((f) => f.key === focusedKey);

  const handleValueChange = (key: string, value: string) => {
    const next = { ...specs };
    if (value === "") {
      delete next[key];
    } else {
      next[key] = value;
    }
    onChangeSpecs(next);
  };

  const handleFractionTap = (suffix: string) => {
    if (!focusedKey || readOnly) return;
    const current = specs[focusedKey] !== undefined ? String(specs[focusedKey]) : "";
    handleValueChange(focusedKey, applyFraction(current, suffix));
  };

  const handleQuickJump = (key: string) => {
    if (!key) return;
    const targetField = template.fields.find((f) => f.key === key);
    if (targetField?.additional) {
      setShowAdditional(true);
    }
    setFocusedKey(key);
    window.setTimeout(() => {
      const el = document.getElementById(`${instanceId}-meas-${key}`);
      el?.focus();
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 30);
  };

  const renderFieldCard = (field: MeasurementFieldDef) => {
    const val = specs[field.key] !== undefined ? String(specs[field.key]) : "";
    const prevVal = previousSpecs[field.key];
    const isFocused = focusedKey === field.key;

    return (
      <div
        key={field.key}
        className={`rounded-xl border-2 p-2.5 transition ${
          isFocused
            ? "border-[#6B1D2F] bg-white shadow-xs"
            : "border-[#E7E0D2] bg-white/85"
        }`}
      >
        <div className="flex items-baseline justify-between gap-1">
          <label
            htmlFor={`${instanceId}-meas-${field.key}`}
            className="text-xs font-bold text-[#1E1B4B]"
          >
            {lang === "te" ? field.labelTe : field.labelEn}
          </label>
          {prevVal !== undefined && String(prevVal) !== "" && (
            <span className="text-[11px] font-medium text-[#1E1B4B]/45 tabular-nums">
              {t.wizard.prevSavedHint}: {String(prevVal)}&Prime;
            </span>
          )}
        </div>
        <input
          id={`${instanceId}-meas-${field.key}`}
          type="text"
          inputMode="decimal"
          readOnly={readOnly}
          value={val}
          onFocus={() => setFocusedKey(field.key)}
          onChange={(e) => handleValueChange(field.key, e.target.value)}
          placeholder="0"
          className="mt-1 min-h-[56px] w-full rounded-lg border border-[#E7E0D2] bg-[#FAF7F0] px-3 text-xl font-extrabold tabular-nums text-[#1E1B4B] focus:border-[#6B1D2F] focus:bg-white focus:outline-none"
        />
      </div>
    );
  };

  return (
    <div className="space-y-3.5">
      {!readOnly && (
        <div className="space-y-2.5">
          {/* Quick-Jump Measurement Dropdown */}
          <select
            value={focusedKey || ""}
            onChange={(e) => handleQuickJump(e.target.value)}
            aria-label={t.customers.quickJump}
            className="min-h-[56px] w-full rounded-2xl border-2 border-[#E7E0D2] bg-white px-3.5 text-sm font-extrabold text-[#1E1B4B] focus:border-[#6B1D2F] focus:outline-none"
          >
            <option value="">{t.customers.quickJump}...</option>
            {template.fields.map((f) => (
              <option key={f.key} value={f.key}>
                {lang === "te" ? f.labelTe : f.labelEn}
                {specs[f.key] ? ` (${specs[f.key]}")` : ""}
              </option>
            ))}
          </select>

          <div
            className={
              showBodyOutline
                ? "grid grid-cols-1 sm:grid-cols-[136px_1fr] gap-2.5 items-start"
                : ""
            }
          >
            {showBodyOutline && (
              <BodyOutlineSVG activeZone={activeField?.zone ?? null} />
            )}

            {/* Fraction Quick-Tap Bar */}
            <div className="rounded-2xl border-2 border-[#E7E0D2] bg-white p-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#1E1B4B]/70 mb-2">
                {focusedKey
                  ? `${
                      lang === "te"
                        ? activeField?.labelTe ?? focusedKey
                        : activeField?.labelEn ?? focusedKey
                    } (+ inch)`
                  : lang === "te"
                  ? "ముందు ఒక కొలత బాక్స్ నొక్కండి"
                  : "Tap any box, then tap fraction:"}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {FRACTIONS.map((frac) => (
                  <button
                    key={frac.suffix}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleFractionTap(frac.suffix)}
                    disabled={!focusedKey}
                    className="min-h-[56px] rounded-xl border-2 border-[#EAB308] bg-[#EAB308]/20 text-xl font-black text-[#1E1B4B] active:bg-[#EAB308] disabled:opacity-40 transition"
                  >
                    {frac.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Primary Fields Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        {primaryFields.map(renderFieldCard)}
      </div>

      {/* Expandable Additional Blouse Details */}
      {additionalFields.length > 0 && (
        <div className="rounded-2xl border-2 border-[#E7E0D2] bg-white/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdditional((prev) => !prev)}
            className="min-h-[56px] w-full flex items-center justify-between px-4 text-sm font-extrabold text-[#6B1D2F]"
          >
            <span>{t.customers.additionalBlouseDetails}</span>
            {showAdditional ? (
              <ChevronUp className="h-5 w-5" />
            ) : (
              <ChevronDown className="h-5 w-5" />
            )}
          </button>

          {showAdditional && (
            <div className="grid grid-cols-2 gap-2.5 border-t border-[#E7E0D2] p-3">
              {additionalFields.map(renderFieldCard)}
            </div>
          )}
        </div>
      )}

      {/* Fit Notes */}
      {onChangeFitNotes !== undefined && (
        <div className="rounded-2xl border-2 border-[#E7E0D2] bg-white p-3">
          <label className="block text-xs font-bold uppercase tracking-wider text-[#1E1B4B]/70">
            {t.customers.fitNotes}
          </label>
          <textarea
            rows={2}
            readOnly={readOnly}
            value={fitNotes}
            onChange={(e) => onChangeFitNotes(e.target.value)}
            placeholder="e.g. Boat neck, deep back, padded princess cut..."
            className="mt-1.5 min-h-[56px] w-full rounded-xl border border-[#E7E0D2] bg-[#FAF7F0] p-3 text-base text-[#1E1B4B] focus:border-[#6B1D2F] focus:outline-none"
          />
        </div>
      )}
    </div>
  );
}
