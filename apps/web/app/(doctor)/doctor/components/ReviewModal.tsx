"use client";

import React from "react";
import { TabletGroupState } from "./TabletPrescriptionForm";

interface ReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: () => Promise<void>;
  isSubmitting: boolean;
  studentName: string;
  allergies?: string[];
  selectedProblems: string[];
  otherProblemText?: string;
  tabletGroups: TabletGroupState[];
  followUp: string;
  customFollowUpDate?: string;
}

export function ReviewModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  studentName,
  allergies = [],
  selectedProblems,
  otherProblemText,
  tabletGroups,
  followUp,
  customFollowUpDate,
}: ReviewModalProps) {
  if (!isOpen) return null;

  // Group scheduled doses across tablet groups by target_date + timeStr
  interface TimeSlotSummary {
    key: string;
    dayLabel: string;
    timeStr: string;
    mealRelation: string;
    tabletsSummary: string[];
  }

  const timeMap = new Map<string, TimeSlotSummary>();

  tabletGroups.forEach((group) => {
    group.schedule.forEach((dose) => {
      const timeKey = `${dose.dateStr}_${dose.timeStr}_${dose.mealRelation}`;
      if (!timeMap.has(timeKey)) {
        timeMap.set(timeKey, {
          key: timeKey,
          dayLabel: dose.dayLabel,
          timeStr: dose.timeStr,
          mealRelation: dose.mealRelation,
          tabletsSummary: [],
        });
      }
      timeMap.get(timeKey)!.tabletsSummary.push(
        `${group.tabletName?.trim() || group.label} x ${group.tabletsPerDose} tablet${
          group.tabletsPerDose > 1 ? "s" : ""
        }`
      );
    });
  });

  const sosGroups = tabletGroups.filter(
    (g) => g.frequency === "SOS" || g.schedule.length === 0
  );

  const sortedSlots = Array.from(timeMap.values()).sort((a, b) =>
    a.key.localeCompare(b.key)
  );

  const validAllergies = (allergies || []).filter(
    (a) => a && !a.toLowerCase().includes("nkda") && !a.toLowerCase().includes("none")
  );

  const followUpDisplay =
    followUp === "tomorrow"
      ? "Tomorrow"
      : followUp === "day_after"
      ? "Day after tomorrow"
      : followUp === "custom" && customFollowUpDate
      ? customFollowUpDate
      : "None requested";

  const allProblems = [...selectedProblems.filter((p) => p !== "Other")];
  if (otherProblemText?.trim()) {
    allProblems.push(otherProblemText.trim());
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-[560px] bg-white rounded-2xl shadow-[0_24px_64px_-12px_rgba(15,27,51,0.2)] border border-black/[0.08] p-6 sm:p-7 flex flex-col space-y-6 z-10 select-none">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-black/[0.06] pb-4">
          <div>
            <h3 className="font-serif text-[22px] font-semibold text-[#0F1B33]">
              Review &amp; Authorize Prescription
            </h3>
            <p className="text-[13px] font-sans text-[#6B7280] mt-0.5">
              Prescription schedule for <strong className="text-[#0F1B33]">{studentName}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl border border-black/10 text-[#6B7280] hover:text-[#0F1B33] hover:bg-neutral-50 flex items-center justify-center text-[18px] transition-colors cursor-pointer"
          >
            ×
          </button>
        </div>

        {/* Content */}
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          {/* Allergy Alert */}
          {validAllergies.length > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200/80 text-[13px] font-sans flex items-start gap-2 shadow-xs">
              <span className="font-bold text-rose-800">Allergy Warning:</span>
              <span className="text-rose-950 font-semibold">{validAllergies.join(", ")}</span>
            </div>
          )}

          {/* Diagnosed Conditions */}
          <div className="space-y-1">
            <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
              DIAGNOSED PROBLEMS
            </div>
            <div className="text-[14px] font-medium text-[#0F1B33]">
              {allProblems.join(", ") || "General Health Review"}
            </div>
          </div>

          {/* Grouped Time Schedule */}
          {sortedSlots.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-black/[0.06]">
            <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
              DOSES BY TIME
            </div>

            <div className="divide-y divide-black/[0.04] text-[13px] font-sans">
              {sortedSlots.map((slot) => (
                <div key={slot.key} className="py-2.5 flex items-baseline justify-between gap-4">
                  <div className="font-medium text-[#0F1B33]">
                    {slot.dayLabel}, {slot.mealRelation} meal ({slot.timeStr}):
                  </div>
                  <div className="text-right text-[#0F1B33] font-semibold bg-neutral-100 px-2 py-0.5 rounded-md">
                    {slot.tabletsSummary.join(", ")}
                  </div>
                </div>
              ))}
            </div>
          </div>
          )}

          {/* As Needed (SOS) Medicines */}
          {sosGroups.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-black/[0.06]">
            <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
              AS NEEDED (SOS)
            </div>
            <div className="divide-y divide-black/[0.04] text-[13px] font-sans">
              {sosGroups.map((g) => (
                <div key={g.id} className="py-2 flex items-baseline justify-between gap-4">
                  <div className="font-medium text-[#0F1B33]">
                    {g.tabletName?.trim() || g.label} &times; {g.tabletsPerDose} tablet{g.tabletsPerDose > 1 ? "s" : ""}
                  </div>
                  <div className="text-right text-[#4B5563] font-medium bg-neutral-100 px-2 py-0.5 rounded-md">
                    SOS (In need &bull; No alarm)
                  </div>
                </div>
              ))}
            </div>
          </div>
          )}

          {/* Follow-up */}
          <div className="pt-2 border-t border-black/[0.06] flex items-baseline justify-between text-[13px] font-sans">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
              FOLLOW-UP DATE
            </span>
            <span className="font-medium text-[#0F1B33]">{followUpDisplay}</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="pt-4 border-t border-black/[0.06] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-5 rounded-xl text-[13px] font-medium text-[#6B7280] hover:text-[#0F1B33] hover:bg-neutral-50 transition-colors cursor-pointer"
          >
            Edit Schedule
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={isSubmitting}
            className="h-10 px-6 rounded-xl bg-[#0F1B33] text-white text-[13px] font-semibold hover:bg-[#1A2D54] disabled:opacity-50 active:scale-95 transition-all shadow-sm cursor-pointer flex items-center gap-2"
          >
            {isSubmitting ? (
              <span>Authorizing &amp; Sending...</span>
            ) : (
              <span>Authorize &amp; Send to Student App</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
