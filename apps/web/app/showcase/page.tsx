"use client";

import React, { useEffect, useState } from "react";
import { QrCode, Smartphone, Sparkles } from "lucide-react";
import { ArtisticDownloadQR } from "@/components/ArtisticDownloadQR";

const DEFAULT_PUBLIC_ORIGIN = "https://kiet-smart-care.vercel.app";

function CapsuleMascot() {
  return (
    <svg
      viewBox="0 0 220 240"
      className="w-[180px] h-[196px] sm:w-[210px] sm:h-[228px] select-none"
      role="img"
      aria-label="Friendly KIET Healthcare capsule mascot pointing to QR code"
    >
      {/* Soft ground shadow */}
      <ellipse cx="105" cy="222" rx="56" ry="10" fill="#E2E8F0" opacity="0.7" />

      {/* Left waving arm */}
      <path
        d="M58 134 C34 124, 24 102, 34 86"
        fill="none"
        stroke="#0F172A"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="34" cy="84" r="8" fill="#BAE6FD" stroke="#0F172A" strokeWidth="4" />

      {/* Right arm pointing toward QR */}
      <path
        d="M152 134 C174 134, 188 124, 202 118"
        fill="none"
        stroke="#0F172A"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <circle cx="204" cy="117" r="8" fill="#FDE68A" stroke="#0F172A" strokeWidth="4" />

      {/* Legs */}
      <path d="M86 196 L86 216" stroke="#0F172A" strokeWidth="7" strokeLinecap="round" />
      <path d="M124 196 L124 216" stroke="#0F172A" strokeWidth="7" strokeLinecap="round" />
      <ellipse cx="80" cy="218" rx="11" ry="5.5" fill="#0F172A" />
      <ellipse cx="130" cy="218" rx="11" ry="5.5" fill="#0F172A" />

      {/* Capsule Body */}
      <g>
        {/* Top coral-red half */}
        <path
          d="M58 118 L58 84 A47 47 0 0 1 152 84 L152 118 Z"
          fill="#E11D48"
          stroke="#0F172A"
          strokeWidth="5.5"
        />
        {/* Bottom sky-blue/white half */}
        <path
          d="M58 118 L152 118 L152 152 A47 47 0 0 1 58 152 Z"
          fill="#0284C7"
          stroke="#0F172A"
          strokeWidth="5.5"
        />
        {/* Gloss highlight */}
        <path
          d="M72 68 C74 56, 84 48, 96 47"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.65"
        />
        {/* White medical badge */}
        <circle cx="105" cy="154" r="14" fill="#FFFFFF" />
        <path d="M105 147 V161 M98 154 H112" stroke="#E11D48" strokeWidth="4" strokeLinecap="round" />
      </g>

      {/* Cute Face */}
      <circle cx="88" cy="92" r="7.5" fill="#FFFFFF" />
      <circle cx="122" cy="92" r="7.5" fill="#FFFFFF" />
      <circle cx="89.5" cy="92" r="4" fill="#0F172A" />
      <circle cx="123.5" cy="92" r="4" fill="#0F172A" />
      <circle cx="91" cy="90" r="1.4" fill="#FFFFFF" />
      <circle cx="125" cy="90" r="1.4" fill="#FFFFFF" />

      {/* Rosy cheeks */}
      <ellipse cx="75" cy="102" rx="6" ry="3.5" fill="#FDA4AF" opacity="0.85" />
      <ellipse cx="135" cy="102" rx="6" ry="3.5" fill="#FDA4AF" opacity="0.85" />

      {/* Smile */}
      <path
        d="M95 103 Q105 113 115 103"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function ShowcasePage() {
  const [origin, setOrigin] = useState<string>(DEFAULT_PUBLIC_ORIGIN);
  const [version, setVersion] = useState<string>("1.1.4");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location?.origin) {
      setOrigin(window.location.origin);
    }
    fetch("/api/student/app-version", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.latest_version) {
          setVersion(data.latest_version);
        }
      })
      .catch(() => {});
  }, []);

  const autoDownloadUrl = `${origin}/api/student/download-apk`;

  return (
    <main className="min-h-screen bg-white text-[#0F172A] px-4 py-10 flex flex-col items-center justify-center">
      <div className="w-full max-w-[780px] flex flex-col items-center space-y-8">
        {/* Top Branding */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#F1F5F9] text-[11px] font-bold uppercase tracking-widest text-[#0F172A]">
            <Sparkles className="w-3.5 h-3.5 text-[#0284C7]" />
            <span>KIET SMARTCITY LAB</span>
          </div>
          <h1 className="font-serif text-[36px] sm:text-[46px] font-semibold tracking-tight text-[#0F1B33] leading-tight">
            KIET Healthcare App
          </h1>
          <p className="text-[15px] text-[#475569] max-w-[480px] mx-auto">
            Never miss a dose. Scan with your phone camera to download the official campus clinic app instantly.
          </p>
        </div>

        {/* Pure White Showcase Stage: Character + Scannable QR */}
        <div className="w-full rounded-[32px] bg-white border border-black/10 shadow-[0_18px_50px_rgba(15,23,42,0.08)] p-6 sm:p-10 grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          {/* Left: Character & Pitch */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8] text-[12px] font-semibold">
              Scan &amp; Download in Seconds!
            </div>
            <CapsuleMascot />
            <div className="flex flex-wrap items-center justify-center gap-2 text-[12px] font-medium text-[#334155]">
              <span className="px-2.5 py-1 rounded-full bg-[#F8FAFC] border border-black/[0.07]">
                Exact-Minute Alarms
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#F8FAFC] border border-black/[0.07]">
                1-Tap Taken
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#F8FAFC] border border-black/[0.07]">
                Android 7.0+
              </span>
            </div>
          </div>

          {/* Right: Big Scannable QR */}
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-[#0F1B33]">
              <QrCode className="w-4 h-4 text-[#0284C7]" />
              <span>Scan to Auto-Download</span>
            </div>

            <div className="rounded-3xl bg-white p-3.5 border border-black/10 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
              <ArtisticDownloadQR url={autoDownloadUrl} sizePx={250} />
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12px] font-semibold">
                <Smartphone className="w-3.5 h-3.5" />
                <span>v{version} &bull; Direct Android APK</span>
              </div>
              <p className="text-[12px] text-[#64748B]">
                Open your camera or any QR scanner — download starts automatically.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
