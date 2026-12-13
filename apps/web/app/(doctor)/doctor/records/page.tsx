"use client";

import React, { useState, useEffect } from "react";

export const dynamic = "force-dynamic";

interface RecordRow {
  id: string;
  visit_date: string;
  student_name: string;
  roll_number: string;
  branch: string;
  problem_category: string;
  clinical_notes: string;
  status: string;
  recovery_response: string;
  doses_summary: string;
  medications: string[];
}

export default function DoctorRecordsPage() {
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<RecordRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [activePreset, setActivePreset] = useState<"all" | "this_month" | "last_month" | "7d" | "today" | "custom">("all");

  const applyDatePreset = (preset: "all" | "this_month" | "last_month" | "7d" | "today") => {
    setActivePreset(preset);
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = now.getMonth();
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    if (preset === "all") {
      setStartDate("");
      setEndDate("");
    } else if (preset === "today") {
      const t = fmt(now);
      setStartDate(t);
      setEndDate(t);
    } else if (preset === "7d") {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setStartDate(fmt(start));
      setEndDate(fmt(now));
    } else if (preset === "this_month") {
      const start = new Date(yyyy, mm, 1);
      const end = new Date(yyyy, mm + 1, 0);
      setStartDate(fmt(start));
      setEndDate(fmt(end));
    } else if (preset === "last_month") {
      const start = new Date(yyyy, mm - 1, 1);
      const end = new Date(yyyy, mm, 0);
      setStartDate(fmt(start));
      setEndDate(fmt(end));
    }
  };

  useEffect(() => {
    const isUnfiltered = !startDate && !endDate && !search;
    let hasCache = false;
    if (isUnfiltered) {
      try {
        const cached = sessionStorage.getItem("doctor_records_cache");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            setRecords(parsed);
            setIsLoading(false);
            hasCache = true;
          }
        }
      } catch {}
    }

    const timer = setTimeout(async () => {
      if (!hasCache) setIsLoading(true);
      setLoadError(null);
      try {
        const params = new URLSearchParams();
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        if (search) params.set("search", search);

        const res = await fetch(`/api/doctor/records?${params.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          const nextRecords = data.records || [];
          setRecords(nextRecords);
          if (isUnfiltered) {
            try {
              sessionStorage.setItem("doctor_records_cache", JSON.stringify(nextRecords));
            } catch {}
          }
        } else {
          setLoadError("Unable to load clinical records. Please retry.");
        }
      } catch (err) {
        console.warn("Failed to load doctor records:", err);
        setLoadError("Network error while loading records. Please retry.");
      } finally {
        setIsLoading(false);
      }
    }, search ? 250 : 0);

    return () => clearTimeout(timer);
  }, [startDate, endDate, search, reloadTick]);

  const handleDownloadCSV = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      params.set("range", startDate && endDate ? "range" : "all");

      const res = await fetch(`/api/doctor/export?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `Doctor_Patient_Records_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (e) {
      console.warn("Export CSV error:", e);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="w-full flex-1 flex flex-col py-6 select-none">
      {/* Header Section */}
      <div className="pb-5 border-b border-black/[0.06] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
            PATIENT HISTORY
          </div>
          <h1 className="font-serif text-[clamp(28px,3vw,36px)] font-semibold text-[#0F1B33] tracking-tight leading-[1.25]">
            Clinical Records
          </h1>
          <p className="text-[14px] font-sans text-[#6B7280] leading-normal">
            Archived OPD consultations, prescription histories, and student follow-up outcomes.
          </p>
        </div>

        {/* Download CSV Button */}
        <button
          type="button"
          onClick={handleDownloadCSV}
          disabled={isExporting}
          className="h-8 px-4 rounded-[10px] bg-[#1D4ED8] text-white text-[13px] font-medium hover:bg-[#1E40AF] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          {isExporting ? "Generating CSV..." : "Download CSV"}
        </button>
      </div>

      {/* Filter Controls Row */}
      <div className="py-4 border-b border-[#E5E7EB] flex flex-wrap items-center gap-3 text-[13px]">
        {/* Quick Month / Period Presets */}
        <div className="flex flex-wrap items-center gap-1.5 mr-2">
          {[
            { id: "all", label: "All" },
            { id: "this_month", label: "This month" },
            { id: "last_month", label: "Last month" },
            { id: "7d", label: "Last 7 days" },
            { id: "today", label: "Today" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyDatePreset(p.id as any)}
              className={`h-8 px-3 rounded-[8px] text-[12px] font-medium border transition-colors cursor-pointer ${
                activePreset === p.id
                  ? "bg-[#0F1B33] text-white border-[#0F1B33]"
                  : "bg-white text-[#0F1B33] border-[#E5E7EB] hover:bg-neutral-50"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[#6B7280]">From:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setActivePreset("custom");
            }}
            className="h-8 px-2.5 border border-[#E5E7EB] rounded-[6px] text-[#0F1B33]"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[#6B7280]">To:</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setActivePreset("custom");
            }}
            className="h-8 px-2.5 border border-[#E5E7EB] rounded-[6px] text-[#0F1B33]"
          />
        </div>

        <div className="flex items-center gap-3 ml-auto">
          {!isLoading && (
            <span className="text-[12px] font-mono text-[#6B7280] whitespace-nowrap">
              {records.length} record{records.length === 1 ? "" : "s"}
            </span>
          )}
          <div className="w-56">
            <input
              type="text"
              placeholder="Search student or problem..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-8 px-3 text-[13px] border border-[#E5E7EB] rounded-[6px] text-[#0F1B33] placeholder-[#9CA3AF] focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
        </div>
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

      {/* Records Table */}
      <div className="flex-1 mt-4 overflow-y-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280] border-b border-[#E5E7EB]">
              <th className="py-3 pr-4 font-semibold">DATE</th>
              <th className="py-3 px-4 font-semibold">STUDENT</th>
              <th className="py-3 px-4 font-semibold">ROLL NUMBER</th>
              <th className="py-3 px-4 font-semibold">BRANCH</th>
              <th className="py-3 px-4 font-semibold">PROBLEM</th>
              <th className="py-3 px-4 font-semibold">OUTCOME</th>
              <th className="py-3 pl-4 text-right font-semibold"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] text-[13px] font-sans">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#6B7280]">
                  Loading clinical records...
                </td>
              </tr>
            ) : records.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-[#6B7280]">
                  No records in this period.
                </td>
              </tr>
            ) : (
              records.map((r) => {
                const dateStr = new Date(r.visit_date).toLocaleDateString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                });

                return (
                  <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 pr-4 font-mono text-[12px] text-[#6B7280] tabular-nums whitespace-nowrap">
                      {dateStr}
                    </td>
                    <td className="py-3 px-4 font-serif font-bold text-[#0F1B33]">
                      {r.student_name}
                    </td>
                    <td className="py-3 px-4 font-mono text-[12px] text-[#0F1B33] tabular-nums">
                      {r.roll_number}
                    </td>
                    <td className="py-3 px-4 text-[#6B7280]">{r.branch}</td>
                    <td className="py-3 px-4 text-[#0F1B33] font-medium">
                      {r.problem_category}
                    </td>
                    <td className="py-3 px-4 font-medium">
                      <span
                        className={
                          r.recovery_response === "Recovered" ||
                          r.recovery_response === "Course completed"
                            ? "text-[#059669]"
                            : r.recovery_response === "Needs attention"
                            ? "text-[#B91C1C]"
                            : r.recovery_response?.startsWith("Course ended")
                            ? "text-[#B45309]"
                            : "text-[#1D4ED8]"
                        }
                      >
                        {r.recovery_response || r.status}
                      </span>
                    </td>
                    <td className="py-3 pl-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedRecord(r)}
                        className="text-[13px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Details Side Drawer */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/20"
            onClick={() => setSelectedRecord(null)}
          />
          <div className="relative w-full max-w-[440px] bg-white h-full shadow-2xl border-l border-[#E5E7EB] z-10 p-6 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
                <h3 className="font-serif text-[18px] font-bold text-[#0F1B33]">
                  Consultation Record
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedRecord(null)}
                  className="w-7 h-7 rounded-[6px] border border-[#E5E7EB] text-[#6B7280] flex items-center justify-center text-[16px]"
                >
                  ×
                </button>
              </div>

              <div className="space-y-2.5 text-[13px] font-sans">
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Date:</span>
                  <span className="font-mono text-[#0F1B33]">
                    {new Date(selectedRecord.visit_date).toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Student:</span>
                  <span className="font-medium text-[#0F1B33]">
                    {selectedRecord.student_name} ({selectedRecord.roll_number})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Diagnosis:</span>
                  <span className="font-semibold text-[#0F1B33]">
                    {selectedRecord.problem_category}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Outcome:</span>
                  <span className="font-medium text-[#0F1B33]">
                    {selectedRecord.recovery_response || selectedRecord.status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Dose Progress:</span>
                  <span className="font-medium text-[#0F1B33]">
                    {selectedRecord.doses_summary}
                  </span>
                </div>
                {selectedRecord.medications?.length > 0 && (
                  <div className="pt-2 border-t border-[#E5E7EB]">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] mb-1.5">
                      PRESCRIBED MEDICATIONS
                    </div>
                    <ul className="space-y-1 text-[#0F1B33] font-medium">
                      {selectedRecord.medications.map((med, i) => (
                        <li key={i}>• {med}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-[#E5E7EB] flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="h-9 px-5 rounded-[10px] bg-[#0F1B33] text-white text-[13px] font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

