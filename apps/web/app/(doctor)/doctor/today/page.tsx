"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export const dynamic = "force-dynamic";

export default function DoctorTodayPage() {
  const router = useRouter();
  const [patients, setPatients] = useState<any[]>([]);
  const [summary, setSummary] = useState({
    patients_seen: 0,
    courses_active: 0,
    alerts: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let hasCache = false;
    try {
      const cached = sessionStorage.getItem("doctor_today_cache");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.summary) setSummary(parsed.summary);
        if (Array.isArray(parsed?.todayPatients)) {
          setPatients(parsed.todayPatients);
          setIsLoading(false);
          hasCache = true;
        }
      }
    } catch {}

    async function loadData() {
      if (!hasCache) setIsLoading(true);
      setLoadError(null);
      try {
        const res = await fetch("/api/doctor/today", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data.summary) setSummary(data.summary);
          if (data.todayPatients) setPatients(data.todayPatients);
          try {
            sessionStorage.setItem(
              "doctor_today_cache",
              JSON.stringify({ summary: data.summary, todayPatients: data.todayPatients })
            );
          } catch {}
        } else {
          setLoadError("Unable to refresh today's patients. Please retry.");
        }
      } catch (err) {
        console.warn("Failed to load today data:", err);
        setLoadError("Network error while loading today's patients.");
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, [reloadTick]);

  return (
    <div className="w-full flex-1 flex flex-col py-6 select-none">
      {/* Header */}
      <div className="pb-5 border-b border-black/[0.06] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
            CLINICAL DESK
          </div>
          <h1 className="font-serif text-[clamp(28px,3vw,36px)] font-semibold text-[#0F1B33] tracking-tight leading-[1.25]">
            Today&apos;s patients
          </h1>
          <p className="text-[14px] font-sans text-[#6B7280] leading-normal">
            {summary.patients_seen} patient{summary.patients_seen === 1 ? "" : "s"} seen today at Campus OPD Clinic.
          </p>
        </div>

        <Link
          href="/doctor"
          className="h-9 px-4 rounded-xl bg-[#0F1B33] text-white text-[13px] font-semibold hover:bg-[#1A2D54] active:scale-95 flex items-center justify-center transition-all shadow-sm shrink-0"
        >
          + New consultation
        </Link>
      </div>

      {/* Error / Retry Banner */}
      {loadError && (
        <div className="mt-4 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[#B91C1C] text-[13px] flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="px-3 py-1 rounded-lg bg-[#B91C1C] text-white text-[12px] font-medium hover:bg-rose-800 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Elevated Table Container */}
      <div className="flex-1 mt-6 overflow-hidden rounded-2xl bg-white border border-black/[0.06] shadow-[0_2px_12px_rgba(15,27,51,0.03)]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280] bg-neutral-50/70 border-b border-black/[0.06]">
              <th className="py-3 px-5 font-semibold">PATIENT</th>
              <th className="py-3 px-4 font-semibold">ROLL NUMBER</th>
              <th className="py-3 px-4 font-semibold">DIAGNOSIS / CONDITION</th>
              <th className="py-3 px-4 font-semibold">TIME</th>
              <th className="py-3 px-4 font-semibold">ALARMS</th>
              <th className="py-3 px-4 font-semibold">STATUS</th>
              <th className="py-3 pr-5 text-right font-semibold">ACTION</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/[0.04] text-[13px] font-sans">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-neutral-500">
                  Loading patients...
                </td>
              </tr>
            ) : patients.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-neutral-500">
                  No patients yet today. Search a roll number on the consultation desk to begin.
                </td>
              </tr>
            ) : (
              patients.map((p) => {
                let badgeColor = "bg-amber-50 text-amber-800 border-amber-200/80";
                let dotColor = "bg-amber-500";
                let statusWord = "Under treatment";
                if (p.status === "recovered") {
                  badgeColor = "bg-emerald-50 text-emerald-800 border-emerald-200/80";
                  dotColor = "bg-emerald-500";
                  statusWord = "Recovered";
                } else if (p.status === "completed") {
                  badgeColor = "bg-emerald-50 text-emerald-800 border-emerald-200/80";
                  dotColor = "bg-emerald-500";
                  statusWord = "Completed";
                } else if (p.status === "needs_attention" || p.status === "not_recovered") {
                  badgeColor = "bg-rose-50 text-rose-800 border-rose-200/80";
                  dotColor = "bg-rose-500";
                  statusWord = "Needs attention";
                } else if (p.status === "no_response") {
                  badgeColor = "bg-neutral-100 text-neutral-700 border-neutral-200";
                  dotColor = "bg-neutral-400";
                  statusWord = "No response";
                }

                return (
                  <tr key={p.id} className="hover:bg-neutral-50/80 transition-colors">
                    <td className="py-3 px-5 font-serif font-bold text-[#0F1B33]">
                      {p.student_name}
                    </td>
                    <td className="py-3 px-4 font-mono text-[12px] text-neutral-600 tabular-nums">
                      {p.roll_number}
                    </td>
                    <td className="py-3 px-4 text-neutral-600 font-medium">{p.problem}</td>
                    <td className="py-3 px-4 font-mono text-[12px] text-neutral-500 tabular-nums">
                      {p.consultation_time}
                    </td>
                    <td className="py-3 px-4">
                      {p.doses_total > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80">
                          ✓ {p.doses_taken >= p.doses_total ? `Done (${p.doses_taken}/${p.doses_total})` : `Set (${p.doses_taken}/${p.doses_total})`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-neutral-100 text-neutral-600 border border-neutral-200">
                          SOS / History
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badgeColor}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                        <span>{statusWord}</span>
                      </span>
                    </td>
                    <td className="py-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => router.push(`/doctor?roll=${p.roll_number}`)}
                        className="text-[12px] font-semibold text-[#0F1B33] bg-neutral-100 hover:bg-neutral-200 px-3 py-1 rounded-lg transition-colors cursor-pointer"
                      >
                        Open record →
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

