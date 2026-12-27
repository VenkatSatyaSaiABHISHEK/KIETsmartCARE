"use client";

import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Download,
  CheckCircle2,
  Smartphone,
  Bell,
  ShieldCheck,
  ArrowRight,
  Copy,
  Check,
  QrCode,
  Maximize2,
  X,
} from "lucide-react";

interface AppVersionInfo {
  latest_version: string;
  latest_version_code: number;
  apk_url: string;
  release_notes: string;
}

const DEFAULT_PUBLIC_ORIGIN = "https://kiet-smart-care.vercel.app";

const MODULE_PALETTE = [
  "#0F172A", // deep navy
  "#0284C7", // sky blue
  "#E11D48", // coral pink
  "#15803D", // emerald green
  "#C2410C", // warm orange
  "#1D4ED8", // royal blue
];

function isFinderModule(r: number, c: number, size: number): boolean {
  const inTopLeft = r < 7 && c < 7;
  const inTopRight = r < 7 && c >= size - 7;
  const inBottomLeft = r >= size - 7 && c < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function ArtisticDownloadQR({ url, sizePx = 220 }: { url: string; sizePx?: number }) {
  const { size, data } = useMemo(() => {
    const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
    return {
      size: qr.modules.size,
      data: qr.modules.data,
    };
  }, [url]);

  const quiet = 3;
  const viewSize = size + quiet * 2;

  const finderSpecs = [
    { x: quiet, y: quiet, outerA: "#E11D48", outerB: "#0284C7", inner: "#0284C7" },
    { x: quiet + size - 7, y: quiet, outerA: "#0284C7", outerB: "#EA580C", inner: "#16A34A" },
    { x: quiet, y: quiet + size - 7, outerA: "#0284C7", outerB: "#DC2626", inner: "#7F1D1D" },
  ];

  const dataCells: React.ReactNode[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFinderModule(r, c, size)) continue;
      if (!data[r * size + c]) continue;
      const color = MODULE_PALETTE[(r * 7 + c * 13) % MODULE_PALETTE.length];
      dataCells.push(
        <rect
          key={`${r}-${c}`}
          x={quiet + c + 0.08}
          y={quiet + r + 0.08}
          width={0.84}
          height={0.84}
          rx={0.28}
          fill={color}
        />
      );
    }
  }

  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      role="img"
      aria-label={`QR code to download KIET Healthcare APK from ${url}`}
      className="select-none"
    >
      <rect x={0} y={0} width={viewSize} height={viewSize} rx={2.5} fill="#FFFFFF" />

      {/* Decorative pastel splashes strictly in the outer margin */}
      <circle cx={1.2} cy={1.3} r={0.7} fill="#BAE6FD" opacity={0.75} />
      <circle cx={viewSize - 1.1} cy={1.5} r={0.65} fill="#FDE68A" opacity={0.8} />
      <circle cx={1.4} cy={viewSize - 1.2} r={0.75} fill="#FBCFE8" opacity={0.75} />
      <circle cx={viewSize - 1.3} cy={viewSize - 1.3} r={0.65} fill="#BBF7D0" opacity={0.8} />
      <circle cx={viewSize / 2} cy={1.0} r={0.45} fill="#E0F2FE" opacity={0.9} />
      <circle cx={viewSize / 2} cy={viewSize - 1.0} r={0.45} fill="#BAE6FD" opacity={0.9} />

      {/* Colorful 7x7 finder patterns with crisp white inner ring for reliable scanning */}
      {finderSpecs.map((f, idx) => (
        <g key={idx}>
          <rect x={f.x} y={f.y} width={7} height={7} rx={1.1} fill={f.outerA} />
          <path
            d={`M ${f.x + 7} ${f.y + 1.1} L ${f.x + 7} ${f.y + 5.9} A 1.1 1.1 0 0 1 ${f.x + 5.9} ${f.y + 7} L ${f.x + 1.1} ${f.y + 7} L ${f.x + 7} ${f.y + 1.1} Z`}
            fill={f.outerB}
          />
          <rect x={f.x + 1} y={f.y + 1} width={5} height={5} rx={0.65} fill="#FFFFFF" />
          <rect x={f.x + 2} y={f.y + 2} width={3} height={3} rx={0.55} fill={f.inner} />
        </g>
      ))}

      {/* High-contrast colorful data modules */}
      {dataCells}
    </svg>
  );
}

export default function DownloadStudentAppPage() {
  const [info, setInfo] = useState<AppVersionInfo>({
    latest_version: "1.0.1",
    latest_version_code: 2,
    apk_url: "/api/student/download-apk",
    release_notes:
      "Exact-minute medicine reminders, tap-to-mark Taken notifications, and instant schedule sync.",
  });
  const [origin, setOrigin] = useState<string>(DEFAULT_PUBLIC_ORIGIN);
  const [copied, setCopied] = useState(false);
  const [qrExpanded, setQrExpanded] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location?.origin) {
      setOrigin(window.location.origin);
    }
    fetch("/api/student/app-version", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.apk_url) {
          setInfo(data);
        }
      })
      .catch(() => {});
  }, []);

  const directDownloadUrl = `${origin}/api/student/download-apk`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(directDownloadUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors on restricted browsers
    }
  };

  return (
    <main className="min-h-screen bg-[#FAF9F5] text-[#111111] px-4 py-12 flex flex-col items-center justify-center">
      <div className="w-full max-w-[540px] space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/[0.05] text-[11px] font-bold uppercase tracking-widest text-[#111111]">
            KIET SMARTCITY LAB
          </div>
          <h1 className="font-serif text-[34px] sm:text-[40px] font-semibold tracking-tight text-[#0F1B33] leading-tight">
            KIET Healthcare App
          </h1>
          <p className="text-[14px] text-[#666664]">
            Official campus clinic &amp; medicine reminder app for KIET students.
          </p>
        </div>

        {/* Download Card */}
        <div className="rounded-3xl bg-white border border-black/10 p-6 sm:p-8 shadow-[0_8px_30px_rgba(0,0,0,0.06)] space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#666664]">
                Android APK • Direct Install
              </div>
              <div className="text-[22px] font-bold text-[#0F1B33] mt-0.5">
                Version {info.latest_version}
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12px] font-semibold">
              Latest Build
            </span>
          </div>

          <p className="text-[13px] text-[#475569] leading-relaxed bg-[#FAF9F5] rounded-2xl p-3.5 border border-black/[0.06]">
            {info.release_notes}
          </p>

          <a
            href="/api/student/download-apk"
            download={`KIET-Healthcare-v${info.latest_version}.apk`}
            className="w-full h-12 rounded-2xl bg-[#0F172A] text-white text-[15px] font-semibold hover:bg-black transition-colors flex items-center justify-center gap-2.5 shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>Download KIET Healthcare APK</span>
            <ArrowRight className="w-4 h-4 opacity-75" />
          </a>

          <div className="text-[11px] text-center text-[#666664]">
            Package: <span className="font-mono">edu.kiet.smartcare.student</span> &bull; Android 7.0+
          </div>

          {/* Direct Link + Scan-to-Download QR */}
          <div className="pt-4 border-t border-black/[0.08] space-y-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#666664]">
                Direct Download Link
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-[#FAF9F5] border border-black/[0.08] px-3 py-2">
                <span className="text-[12px] font-mono text-[#0F1B33] truncate flex-1">
                  {directDownloadUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-black/10 text-[11px] font-semibold text-[#111111] hover:bg-black/[0.04] shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-[#FAF9F5] border border-black/[0.08] p-4 flex flex-col items-center text-center space-y-3">
              <div className="flex items-center justify-between w-full">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0F1B33]">
                  <QrCode className="w-3.5 h-3.5" />
                  Scan to Auto-Download
                </span>
                <button
                  type="button"
                  onClick={() => setQrExpanded(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Full Screen</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setQrExpanded(true)}
                className="rounded-2xl bg-white p-2.5 border border-black/[0.08] shadow-sm hover:shadow-md transition-shadow"
                title="Tap to enlarge QR code"
              >
                <ArtisticDownloadQR url={directDownloadUrl} sizePx={210} />
              </button>

              <p className="text-[12px] text-[#475569] leading-snug max-w-[320px]">
                Another student can scan this QR with any phone camera to start downloading the APK automatically.
              </p>
            </div>
          </div>
        </div>

        {/* 3-Step Install Guide */}
        <div className="rounded-2xl bg-white border border-black/[0.08] p-5 space-y-3">
          <div className="text-[12px] font-bold uppercase tracking-wider text-[#666664]">
            How to Install (Takes 30 Seconds)
          </div>
          <div className="space-y-2.5 text-[13px] text-[#334155]">
            <div className="flex items-start gap-2.5">
              <Smartphone className="w-4 h-4 text-[#0F1B33] shrink-0 mt-0.5" />
              <span>
                Tap <strong>Download KIET Healthcare APK</strong> above and open the downloaded file. If prompted, tap <strong>Allow from this source</strong>.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Sign in with your <strong>KIET Roll Number</strong> (use your Roll Number as password).
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <Bell className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
              <span>
                Allow <strong>Notifications</strong> so medicine reminders ring automatically on time.
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-4 text-[12px] text-[#666664]">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Verified KIET Clinic Build
          </span>
          <span>&bull;</span>
          <a href="/privacy" className="underline hover:text-[#111111]">
            Privacy Policy
          </a>
        </div>
      </div>

      {qrExpanded && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setQrExpanded(false)}
        >
          <div
            className="bg-white rounded-3xl p-6 max-w-[360px] w-full flex flex-col items-center text-center space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between w-full">
              <div className="text-left">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#666664]">
                  KIET SMARTCITY LAB
                </div>
                <div className="text-[16px] font-bold text-[#0F1B33]">
                  Scan to Download APK
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQrExpanded(false)}
                className="p-2 rounded-full hover:bg-black/[0.06] text-[#111111]"
                aria-label="Close full-screen QR"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-2xl bg-white p-2 border border-black/10">
              <ArtisticDownloadQR url={directDownloadUrl} sizePx={280} />
            </div>
            <p className="text-[12px] text-[#475569]">
              Point your phone camera here to download <strong>KIET Healthcare v{info.latest_version}</strong> automatically.
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
