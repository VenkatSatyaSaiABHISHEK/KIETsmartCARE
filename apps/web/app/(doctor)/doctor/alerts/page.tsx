"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";

export const dynamic = "force-dynamic";

interface AlertRow {
  id: string;
  student_id: string;
  student_name: string;
  roll_number: string;
  phone: string;
  problem_category: string;
  reason: string;
  reported_at: string;
  severity: string;
  status: string;
  medicines: string[];
}

interface GroupedStudentAlert {
  student_key: string;
  student_id: string;
  student_name: string;
  roll_number: string;
  phone: string;
  diagnoses: string[];
  reasons: string[];
  primary_reason: string;
  latest_reported_at: string;
  alerts: AlertRow[];
}

function formatWaiting(createdAt: string): string {
  const diffMs = Date.now() - new Date(createdAt).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `Waiting ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Waiting ${hours} hr`;
  const days = Math.floor(hours / 24);
  return `Waiting ${days} day${days > 1 ? "s" : ""}`;
}

export default function DoctorAlertsPage() {
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<GroupedStudentAlert | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isResolving, setIsResolving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAlerts = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/doctor/alerts", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const nextAlerts = data.alerts || [];
        setAlerts(nextAlerts);
        try {
          sessionStorage.setItem("doctor_alerts_cache", JSON.stringify(nextAlerts));
        } catch {}
      } else {
        setLoadError("Unable to load latest alerts. Please retry.");
      }
    } catch (e) {
      console.warn("Failed to load doctor alerts:", e);
      setLoadError("Network error while loading alerts. Please retry.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let hasCache = false;
    try {
      const cached = sessionStorage.getItem("doctor_alerts_cache");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setAlerts(parsed);
          setIsLoading(false);
          hasCache = true;
        }
      }
    } catch {}

    loadAlerts(!hasCache);

    // Supabase Realtime
    const supabase = createClient();
    const channel = supabase
      .channel("doctor_alerts_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "alerts" },
        () => loadAlerts(false)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAlerts]);

  const handleMarkReviewed = async (alertIds: string[]) => {
    if (alertIds.length === 0) return;
    setIsResolving(true);

    // Optimistically remove immediately for instant UI response
    const idSet = new Set(alertIds);
    const prevAlerts = alerts;
    const remaining = alerts.filter((a) => !idSet.has(a.id));
    setAlerts(remaining);
    setIsDrawerOpen(false);
    setSelectedGroup(null);
    try {
      sessionStorage.setItem("doctor_alerts_cache", JSON.stringify(remaining));
    } catch {}

    try {
      const res = await fetch("/api/doctor/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ alertIds }),
      });
      if (!res.ok) {
        // Revert if failed
        setAlerts(prevAlerts);
      } else {
        window.dispatchEvent(new Event("doctor-alerts-updated"));
        loadAlerts(false);
      }
    } catch (e) {
      console.warn("Failed to mark reviewed:", e);
      setAlerts(prevAlerts);
    } finally {
      setIsResolving(false);
    }
  };

  // Group alerts by student so each student appears once with all their complaints
  const groupedAlerts: GroupedStudentAlert[] = React.useMemo(() => {
    const map = new Map<string, GroupedStudentAlert>();
    for (const alert of alerts) {
      const key = alert.student_id || alert.roll_number || alert.id;
      if (!map.has(key)) {
        map.set(key, {
          student_key: key,
          student_id: alert.student_id,
          student_name: alert.student_name,
          roll_number: alert.roll_number,
          phone: alert.phone,
          diagnoses: alert.problem_category ? [alert.problem_category] : [],
          reasons: [alert.reason],
          primary_reason: alert.reason,
          latest_reported_at: alert.reported_at,
          alerts: [alert],
        });
      } else {
        const group = map.get(key)!;
        group.alerts.push(alert);
        if (alert.problem_category && !group.diagnoses.includes(alert.problem_category)) {
          group.diagnoses.push(alert.problem_category);
        }
        if (alert.reason && !group.reasons.includes(alert.reason)) {
          group.reasons.push(alert.reason);
        }
        if (new Date(alert.reported_at) > new Date(group.latest_reported_at)) {
          group.latest_reported_at = alert.reported_at;
          group.primary_reason = alert.reason;
        }
      }
    }
    return Array.from(map.values());
  }, [alerts]);

  return (
    <div className="w-full flex-1 flex flex-col py-6 select-none">
      {/* Header */}
      <div className="pb-5 border-b border-black/[0.06] flex flex-col gap-1.5">
        <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
          CLINICAL ALERTS
        </div>
        <h1 className="font-serif text-[clamp(28px,3vw,36px)] font-semibold text-[#0F1B33] tracking-tight leading-[1.25]">
          Priority Alerts
        </h1>
        <p className="text-[14px] font-sans text-[#6B7280] leading-normal">
          Students who visited 2 or more times within the last 4 days. Contact them to check on recovery.
        </p>
      </div>

      {/* Error / Retry Banner */}
      {loadError && (
        <div className="mt-4 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[#B91C1C] text-[13px] flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => loadAlerts(true)}
            className="px-3 py-1 rounded-lg bg-[#B91C1C] text-white text-[12px] font-medium hover:bg-rose-800 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Alerts List: Compact grouped rows by student */}
      <div className="flex-1 mt-6 divide-y divide-[#E5E7EB]">
        {isLoading && groupedAlerts.length === 0 ? (
          <div className="py-12 text-center text-[14px] text-[#6B7280]">
            Loading alerts...
          </div>
        ) : groupedAlerts.length === 0 ? (
          <div className="py-12 text-center text-[14px] text-[#6B7280]">
            No repeat-visit alerts in the last 4 days.
          </div>
        ) : (
          groupedAlerts.map((group) => (
            <div
              key={group.student_key}
              className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 px-2 rounded-[6px] transition-colors"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-serif font-bold text-[16px] text-[#0F1B33]">
                    {group.student_name}
                  </span>
                  <span className="font-mono text-[12px] text-[#6B7280] tabular-nums">
                    {group.roll_number}
                  </span>
                  {group.alerts.length > 1 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[#B91C1C] text-[11px] font-semibold">
                      {group.alerts.length} complaints
                    </span>
                  )}
                </div>
                <div className="text-[12px] font-sans text-[#6B7280]">
                  Diagnosis: {group.diagnoses.join(", ")}
                </div>
              </div>

              <div className="flex items-center gap-6">
                <div className="text-right">
                  <div className="text-[13px] font-semibold text-[#B91C1C]">
                    {group.reasons.join(" · ")}
                  </div>
                  <div className="text-[11px] font-sans text-[#6B7280]">
                    {formatWaiting(group.latest_reported_at)}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroup(group);
                      setIsDrawerOpen(true);
                    }}
                    className="text-[13px] font-medium text-[#0F1B33] hover:underline cursor-pointer"
                  >
                    Open case
                  </button>

                  <button
                    type="button"
                    disabled={isResolving}
                    onClick={() => handleMarkReviewed(group.alerts.map((a) => a.id))}
                    className="h-8 px-3.5 rounded-[10px] bg-[#1D4ED8] text-white text-[12px] font-medium hover:bg-[#1E40AF] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    Mark reviewed
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Case Details Drawer */}
      {isDrawerOpen && selectedGroup && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/20"
            onClick={() => setIsDrawerOpen(false)}
          />
          <div className="relative w-full max-w-[440px] bg-white h-full shadow-2xl border-l border-[#E5E7EB] z-10 p-6 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
                <h3 className="font-serif text-[18px] font-bold text-[#0F1B33]">
                  Case Details
                </h3>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="w-7 h-7 rounded-[6px] border border-[#E5E7EB] text-[#6B7280] flex items-center justify-center"
                >
                  ×
                </button>
              </div>

              <div className="space-y-2 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Student:</span>
                  <span className="font-medium text-[#0F1B33]">{selectedGroup.student_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Roll Number:</span>
                  <span className="font-mono text-[#0F1B33]">{selectedGroup.roll_number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Phone:</span>
                  <span className="font-mono text-[#0F1B33]">{selectedGroup.phone}</span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E5E7EB] space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
                  COMPLAINTS ({selectedGroup.alerts.length})
                </div>
                <div className="space-y-2">
                  {selectedGroup.alerts.map((al) => (
                    <div
                      key={al.id}
                      className="p-3 rounded-xl bg-neutral-50 border border-[#E5E7EB] space-y-1 text-[12px]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#0F1B33]">
                          {al.problem_category}
                        </span>
                        <span className="text-[11px] text-[#6B7280]">
                          {formatWaiting(al.reported_at)}
                        </span>
                      </div>
                      <div className="font-semibold text-[#B91C1C]">{al.reason}</div>
                      {al.medicines?.length > 0 && (
                        <div className="text-[#6B7280]">
                          Meds: {al.medicines.join(", ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E5E7EB] flex items-center justify-end gap-3 mt-4">
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                className="h-9 px-4 text-[13px] font-medium text-[#6B7280]"
              >
                Close
              </button>
              <button
                type="button"
                disabled={isResolving}
                onClick={() => handleMarkReviewed(selectedGroup.alerts.map((a) => a.id))}
                className="h-9 px-5 rounded-[10px] bg-[#1D4ED8] text-white text-[13px] font-medium hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {isResolving ? "Resolving..." : "Resolve All"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

