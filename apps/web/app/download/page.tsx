"use client";

import React, { useEffect, useState } from "react";
import { Download, CheckCircle2, Smartphone, Bell, ShieldCheck, ArrowRight } from "lucide-react";

interface AppVersionInfo {
  latest_version: string;
  latest_version_code: number;
  apk_url: string;
  release_notes: string;
}

export default function DownloadStudentAppPage() {
  const [info, setInfo] = useState<AppVersionInfo>({
    latest_version: "1.1.1",
    latest_version_code: 3,
    apk_url: "/api/student/download-apk",
    release_notes:
      "Exact-minute medicine reminders, tap-to-mark Taken notifications, and instant schedule sync.",
  });

  useEffect(() => {
    fetch("/api/student/app-version", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.apk_url) {
          setInfo(data);
        }
      })
      .catch(() => {});
  }, []);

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
    </main>
  );
}
