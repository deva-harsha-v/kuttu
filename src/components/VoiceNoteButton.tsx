"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mic, MicOff } from "lucide-react";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useOnlineStatus } from "@/lib/useOnlineStatus";

interface VoiceNoteButtonProps {
  onTranscript: (text: string) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const emptySubscribe = () => () => {};

function getSpeechSupportedSnapshot(): boolean {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

export function VoiceNoteButton({ onTranscript }: VoiceNoteButtonProps) {
  const { lang, t } = useI18n();
  const online = useOnlineStatus();
  const supported = useSyncExternalStore(
    emptySubscribe,
    getSpeechSupportedSnapshot,
    () => true
  );
  const [listening, setListening] = useState(false);
  const [overrideLocale, setOverrideLocale] = useState<"te-IN" | "en-IN" | null>(
    null
  );
  const speechLocale = overrideLocale ?? (lang === "te" ? "te-IN" : "en-IN");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (!online) {
      recognitionRef.current?.stop();
    }
  }, [online]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleDictation = () => {
    if (!online || !supported) return;

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = speechLocale;
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const transcripts: string[] = [];
      for (let i = 0; i < event.results.length; i++) {
        transcripts.push(event.results[i][0].transcript);
      }
      const joined = transcripts.join(" ").trim();
      if (joined) {
        onTranscript(joined);
      }
    };

    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const disabled = !online || !supported;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={toggleDictation}
          className={`min-h-[56px] flex-1 flex items-center justify-center gap-2 rounded-xl border-2 px-4 font-bold transition active:scale-95 ${
            disabled
              ? "border-[#E7E0D2] bg-[#F3EDE0] text-[#1E1B4B]/45 cursor-not-allowed"
              : listening
              ? "border-[#DC2626] bg-[#FEE2E2] text-[#DC2626] animate-pulse"
              : "border-[#6B1D2F]/30 bg-white text-[#6B1D2F]"
          }`}
        >
          {disabled ? (
            <MicOff className="h-5 w-5 shrink-0" />
          ) : (
            <Mic className="h-5 w-5 shrink-0" />
          )}
          <span>
            {!online
              ? t.wizard.voiceOffline
              : !supported
              ? t.wizard.voiceUnsupported
              : listening
              ? t.wizard.listening
              : t.wizard.voiceDictate}
          </span>
        </button>

        {online && supported && (
          <button
            type="button"
            onClick={() =>
              setOverrideLocale(speechLocale === "te-IN" ? "en-IN" : "te-IN")
            }
            className="min-h-[56px] min-w-[68px] rounded-xl border-2 border-[#E7E0D2] bg-white px-2 text-xs font-extrabold text-[#1E1B4B]"
          >
            {speechLocale === "te-IN" ? "తెలుగు" : "EN-IN"}
          </button>
        )}
      </div>
    </div>
  );
}
