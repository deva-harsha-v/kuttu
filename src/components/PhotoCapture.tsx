"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  ImagePlus,
  Loader2,
  Palette,
  Plus,
  Ruler,
  Shirt,
  UploadCloud,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { PhotoCategory } from "@/lib/supabase/types";

export interface CategorizedPhotoBlobs {
  cloth: Blob[];
  design: Blob[];
  measurement_ref: Blob[];
}

interface BasePhotoCaptureProps {
  variant?: "standard";
  blobs: Blob[];
  onChangeBlobs: (next: Blob[]) => void;
}

interface AvatarPhotoCaptureProps {
  variant: "avatar";
  avatarBlob: Blob | null;
  existingAvatarUrl?: string | null;
  onChangeAvatarBlob: (next: Blob | null) => void;
}

interface CategorizedPhotoCaptureProps {
  variant: "categorized";
  categorizedBlobs: CategorizedPhotoBlobs;
  onChangeCategorizedBlobs: (next: CategorizedPhotoBlobs) => void;
}

type PhotoCaptureProps =
  | BasePhotoCaptureProps
  | AvatarPhotoCaptureProps
  | CategorizedPhotoCaptureProps;

export async function compressImageFile(file: File): Promise<Blob> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to decode image"));
      image.src = objectUrl;
    });

    const maxDim = 1024;
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");

    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/webp", 0.75);
    });

    if (blob && blob.type === "image/webp") {
      return blob;
    }

    const jpegBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.75);
    });

    if (!jpegBlob) {
      throw new Error("Compression failed");
    }
    return jpegBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function BlobThumbnail({
  blob,
  alt,
  onRemove,
}: {
  blob: Blob;
  alt: string;
  onRemove: () => void;
}) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);

  useEffect(() => {
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [url]);

  return (
    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 border-[#E7E0D2] bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} className="h-full w-full object-cover" />
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove photo"
        className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#1E1B4B]/85 text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function PhotoSourceBottomSheet({
  open,
  onClose,
  onTakePhoto,
  onChooseGallery,
}: {
  open: boolean;
  onClose: () => void;
  onTakePhoto: () => void;
  onChooseGallery: () => void;
}) {
  const { t } = useI18n();
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-t-3xl border-t-2 border-[#E7E0D2] bg-[#FAF7F0] p-4 pb-8 shadow-2xl space-y-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-[#E7E0D2]" />

        <button
          type="button"
          onClick={onTakePhoto}
          className="min-h-[56px] w-full flex items-center gap-3.5 rounded-2xl border-2 border-[#E7E0D2] bg-white px-4 font-extrabold text-[#1E1B4B] active:bg-[#EAB308]/20"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#6B1D2F] text-[#FAF7F0]">
            <Camera className="h-5 w-5" />
          </span>
          <span>{t.photos.takePhoto}</span>
        </button>

        <button
          type="button"
          onClick={onChooseGallery}
          className="min-h-[56px] w-full flex items-center gap-3.5 rounded-2xl border-2 border-[#E7E0D2] bg-white px-4 font-extrabold text-[#1E1B4B] active:bg-[#EAB308]/20"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAB308] text-[#1E1B4B]">
            <ImagePlus className="h-5 w-5" />
          </span>
          <span>{t.photos.chooseGallery}</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[56px] w-full rounded-2xl font-extrabold text-[#DC2626] active:bg-[#FEE2E2]"
        >
          {t.photos.cancel}
        </button>
      </div>
    </div>
  );
}

export function PhotoCapture(props: PhotoCaptureProps) {
  const { t } = useI18n();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [compressing, setCompressing] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<PhotoCategory | null>(
    null
  );
  const [sheetOpen, setSheetOpen] = useState(false);

  const avatarPreviewUrl = useMemo(() => {
    if (props.variant === "avatar" && props.avatarBlob) {
      return URL.createObjectURL(props.avatarBlob);
    }
    return null;
  }, [props]);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setCompressing(true);
    setPhotoError(null);
    try {
      const nextBlobs: Blob[] = [];
      for (const file of Array.from(fileList)) {
        const compressed = await compressImageFile(file);
        nextBlobs.push(compressed);
      }

      if (props.variant === "avatar") {
        props.onChangeAvatarBlob(nextBlobs[0] ?? null);
      } else if (props.variant === "categorized") {
        const cat = activeCategory ?? "cloth";
        const curr = props.categorizedBlobs;
        props.onChangeCategorizedBlobs({
          ...curr,
          [cat]: [...curr[cat], ...nextBlobs],
        });
      } else {
        props.onChangeBlobs([...props.blobs, ...nextBlobs]);
      }
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : "Could not process selected photo."
      );
    } finally {
      setCompressing(false);
      setActiveCategory(null);
    }
  };

  if (props.variant === "avatar") {
    const displayUrl = avatarPreviewUrl || props.existingAvatarUrl || "";
    return (
      <div className="flex flex-col items-center">
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <div className="relative">
          <button
            type="button"
            disabled={compressing}
            onClick={() => setSheetOpen(true)}
            aria-label="Upload customer photo"
            className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-3 border-[#6B1D2F] bg-white shadow-sm active:scale-95 transition"
          >
            {compressing ? (
              <Loader2 className="h-7 w-7 animate-spin text-[#6B1D2F]" />
            ) : displayUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={displayUrl}
                alt="Customer avatar"
                className="h-full w-full object-cover"
              />
            ) : (
              <UploadCloud className="h-9 w-9 text-[#6B1D2F]/55" />
            )}
          </button>

          <button
            type="button"
            disabled={compressing}
            onClick={() => setSheetOpen(true)}
            aria-label="Take customer photo"
            className="absolute -bottom-1 -right-1 flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#FAF7F0] bg-[#EAB308] text-[#1E1B4B] shadow-md active:scale-95"
          >
            <Camera className="h-5 w-5" />
          </button>
        </div>

        <PhotoSourceBottomSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          onTakePhoto={() => {
            setSheetOpen(false);
            cameraInputRef.current?.click();
          }}
          onChooseGallery={() => {
            setSheetOpen(false);
            galleryInputRef.current?.click();
          }}
        />
        {photoError && (
          <p className="mt-2 text-center text-xs font-bold text-[#DC2626]">
            {photoError}
          </p>
        )}
      </div>
    );
  }

  if (props.variant === "categorized") {
    const tiles: {
      key: PhotoCategory;
      label: string;
      icon: React.ReactNode;
      items: Blob[];
    }[] = [
      {
        key: "cloth",
        label: t.photos.cloth,
        icon: <Shirt className="h-6 w-6" />,
        items: props.categorizedBlobs.cloth,
      },
      {
        key: "design",
        label: t.photos.design,
        icon: <Palette className="h-6 w-6" />,
        items: props.categorizedBlobs.design,
      },
      {
        key: "measurement_ref",
        label: t.photos.measurement_ref,
        icon: <Ruler className="h-6 w-6" />,
        items: props.categorizedBlobs.measurement_ref,
      },
    ];

    const allThumbs: { cat: PhotoCategory; idx: number; blob: Blob }[] = [
      ...props.categorizedBlobs.cloth.map((blob, idx) => ({
        cat: "cloth" as const,
        idx,
        blob,
      })),
      ...props.categorizedBlobs.design.map((blob, idx) => ({
        cat: "design" as const,
        idx,
        blob,
      })),
      ...props.categorizedBlobs.measurement_ref.map((blob, idx) => ({
        cat: "measurement_ref" as const,
        idx,
        blob,
      })),
    ];

    return (
      <div className="space-y-2.5">
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <div className="grid grid-cols-3 gap-2">
          {tiles.map((tile) => {
            const count = tile.items.length;
            return (
              <button
                key={tile.key}
                type="button"
                disabled={compressing}
                onClick={() => {
                  setActiveCategory(tile.key);
                  setSheetOpen(true);
                }}
                className={`relative min-h-[92px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-2 text-center transition active:scale-95 ${
                  count > 0
                    ? "border-[#6B1D2F] bg-[#6B1D2F]/8 text-[#6B1D2F]"
                    : "border-[#E7E0D2] bg-[#FAF7F0] text-[#1E1B4B]"
                }`}
              >
                {compressing && activeCategory === tile.key ? (
                  <Loader2 className="h-6 w-6 animate-spin text-[#6B1D2F]" />
                ) : (
                  tile.icon
                )}
                <span className="inline-flex items-center justify-center rounded-full bg-[#EAB308]/35 p-0.5 text-[#1E1B4B]">
                  <Plus className="h-3.5 w-3.5" />
                </span>
                <span className="text-[11px] font-extrabold leading-tight">
                  {tile.label}
                </span>
                {count > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#6B1D2F] px-1 text-[10px] font-black text-[#FAF7F0] tabular-nums">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {allThumbs.length > 0 && (
          <div className="flex gap-2 overflow-x-auto py-1">
            {allThumbs.map((entry) => (
              <BlobThumbnail
                key={`${entry.cat}-${entry.idx}`}
                blob={entry.blob}
                alt={t.photos[entry.cat]}
                onRemove={() => {
                  const curr = props.categorizedBlobs;
                  props.onChangeCategorizedBlobs({
                    ...curr,
                    [entry.cat]: curr[entry.cat].filter(
                      (_, i) => i !== entry.idx
                    ),
                  });
                }}
              />
            ))}
          </div>
        )}

        <PhotoSourceBottomSheet
          open={sheetOpen}
          onClose={() => {
            setSheetOpen(false);
            setActiveCategory(null);
          }}
          onTakePhoto={() => {
            setSheetOpen(false);
            cameraInputRef.current?.click();
          }}
          onChooseGallery={() => {
            setSheetOpen(false);
            galleryInputRef.current?.click();
          }}
        />
        {photoError && (
          <p className="text-xs font-bold text-[#DC2626]">{photoError}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <button
          type="button"
          disabled={compressing}
          onClick={() => cameraInputRef.current?.click()}
          className="min-h-[56px] flex-1 flex items-center justify-center gap-2 rounded-2xl border-2 border-[#6B1D2F] bg-[#6B1D2F] px-4 font-bold text-[#FAF7F0] shadow-xs active:scale-95 disabled:opacity-60"
        >
          {compressing ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Camera className="h-5 w-5" />
          )}
          <span>{compressing ? t.wizard.compressing : t.photos.takePhoto}</span>
        </button>

        <button
          type="button"
          disabled={compressing}
          onClick={() => galleryInputRef.current?.click()}
          aria-label="Choose from gallery"
          className="min-h-[56px] min-w-[56px] flex items-center justify-center rounded-2xl border-2 border-[#E7E0D2] bg-white text-[#1E1B4B] active:scale-95 disabled:opacity-60"
        >
          <ImagePlus className="h-5 w-5" />
        </button>
      </div>

      {props.blobs.length > 0 && (
        <div className="flex gap-2.5 overflow-x-auto py-1">
          {props.blobs.map((blob, idx) => (
            <BlobThumbnail
              key={idx}
              blob={blob}
              alt={`Fabric ${idx + 1}`}
              onRemove={() =>
                props.onChangeBlobs(props.blobs.filter((_, i) => i !== idx))
              }
            />
          ))}
        </div>
      )}
      {photoError && (
        <p className="text-xs font-bold text-[#DC2626]">{photoError}</p>
      )}
    </div>
  );
}
