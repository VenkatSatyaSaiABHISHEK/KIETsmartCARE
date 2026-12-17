"use client";

import React, { useState, useEffect, useRef } from "react";
import { searchMedicines, MedicineItem } from "@/lib/doctor/medicine-search";

export type ClinicalSlot = "morning" | "afternoon" | "evening" | "night";
export type DoseFrequency = "OD" | "BID" | "TID" | "QID" | "SOS";

export const FREQUENCY_OPTIONS: {
  code: DoseFrequency;
  label: string;
  sublabel: string;
  dosesPerDay: number;
}[] = [
  { code: "OD", label: "OD", sublabel: "Once a day", dosesPerDay: 1 },
  { code: "BID", label: "BID", sublabel: "Twice a day", dosesPerDay: 2 },
  { code: "TID", label: "TID", sublabel: "3 times a day", dosesPerDay: 3 },
  { code: "QID", label: "QID", sublabel: "4 times a day", dosesPerDay: 4 },
  { code: "SOS", label: "SOS", sublabel: "In need", dosesPerDay: 0 },
];

export interface ScheduledDoseItem {
  id: string;
  slot: ClinicalSlot;
  timeStr: string; // "13:30"
  mealRelation: "before" | "after";
  dayLabel: string; // "Today", "Tomorrow", "Day 3"
  dateStr: string; // YYYY-MM-DD
  displayLabel: string; // "Today afternoon, after food"
}

export interface TabletGroupState {
  id: string;
  label: string; // Fallback label "Tablet 1" ... "Tablet 4"
  tabletName: string; // Entered medicine name
  medicineId?: string | null;
  tabletsPerDose: number; // Default 1
  frequency: DoseFrequency | null; // OD, BID, TID, QID, SOS (null until selected)
  totalDoses: number; // 0 until selected or for SOS; 1-4 for scheduled
  schedule: ScheduledDoseItem[];
}

interface TabletPrescriptionFormProps {
  selectedProblems: string[];
  onToggleProblem: (problem: string) => void;
  otherProblemText: string;
  onChangeOtherText: (text: string) => void;
  tabletGroups: TabletGroupState[];
  onUpdateTabletGroup: (index: number, updated: TabletGroupState) => void;
  onAddTabletGroup: () => void;
  onRemoveTabletGroup: (index: number) => void;
  followUp: string; // "none" | "tomorrow" | "day_after" | "custom"
  customFollowUpDate: string;
  onChangeFollowUp: (val: string, customDate?: string) => void;
  studentMealTimes?: { breakfast: string; lunch: string; dinner: string };
  problemError?: string | null;
  tabletError?: string | null;
}

const PROBLEM_OPTIONS = [
  "Headache",
  "Body pain",
  "Fever",
  "Cold and cough",
  "Stomach pain",
  "Vomiting",
  "Sore throat",
  "Injury",
];

export function TabletPrescriptionForm({
  selectedProblems,
  onToggleProblem,
  otherProblemText,
  onChangeOtherText,
  tabletGroups,
  onUpdateTabletGroup,
  onAddTabletGroup,
  onRemoveTabletGroup,
  followUp,
  customFollowUpDate,
  onChangeFollowUp,
  studentMealTimes,
  problemError,
  tabletError,
}: TabletPrescriptionFormProps) {
  // Popover state for editing a schedule segment
  const [activePopover, setActivePopover] = useState<{
    groupIndex: number;
    doseIndex: number;
  } | null>(null);

  // Medicine catalog & fast similarity search dropdown state
  const [medicineCatalog, setMedicineCatalog] = useState<MedicineItem[]>([]);
  const [activeSearchGroupIdx, setActiveSearchGroupIdx] = useState<number | null>(null);
  const [highlightedResultIdx, setHighlightedResultIdx] = useState<number>(0);
  const [justSelectedGroupIdx, setJustSelectedGroupIdx] = useState<number | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch("/api/doctor/medicines", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (mounted && data && Array.isArray(data.medicines)) {
          setMedicineCatalog(data.medicines);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setActiveSearchGroupIdx(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleTabletNameChange = (groupIndex: number, name: string) => {
    const group = tabletGroups[groupIndex];
    onUpdateTabletGroup(groupIndex, {
      ...group,
      tabletName: name,
      medicineId: null,
    });
    setActiveSearchGroupIdx(name.trim().length > 0 ? groupIndex : null);
    setHighlightedResultIdx(0);
  };

  const handleSelectMedicine = (groupIndex: number, med: MedicineItem) => {
    const group = tabletGroups[groupIndex];
    onUpdateTabletGroup(groupIndex, {
      ...group,
      tabletName: med.name,
      medicineId: med.id,
    });
    setActiveSearchGroupIdx(null);
    setJustSelectedGroupIdx(groupIndex);
    setTimeout(() => {
      setJustSelectedGroupIdx((prev) => (prev === groupIndex ? null : prev));
    }, 1600);
  };

  // Helper to calculate initial sequential doses
  const generateDoses = (
    count: number,
    mealRelation: "before" | "after" = "after"
  ): ScheduledDoseItem[] => {
    const list: ScheduledDoseItem[] = [];
    const now = new Date();
    const currentMins = now.getHours() * 60 + now.getMinutes();

    // Default times or adjusted by student's meal times
    const slotTimes: Record<ClinicalSlot, { time: string; mins: number }> = {
      morning: { time: "08:00", mins: 8 * 60 },
      afternoon: { time: "13:30", mins: 13 * 60 + 30 },
      evening: { time: "17:00", mins: 17 * 60 },
      night: { time: "20:30", mins: 20 * 60 + 30 },
    };

    if (studentMealTimes) {
      if (studentMealTimes.breakfast) {
        const [h, m] = studentMealTimes.breakfast.split(":").map(Number);
        const adj = mealRelation === "before" ? -30 : 30;
        const total = h * 60 + m + adj;
        slotTimes.morning = {
          time: `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`,
          mins: total,
        };
      }
      if (studentMealTimes.lunch) {
        const [h, m] = studentMealTimes.lunch.split(":").map(Number);
        const adj = mealRelation === "before" ? -30 : 30;
        const total = h * 60 + m + adj;
        slotTimes.afternoon = {
          time: `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`,
          mins: total,
        };
      }
      if (studentMealTimes.dinner) {
        const [h, m] = studentMealTimes.dinner.split(":").map(Number);
        const adj = mealRelation === "before" ? -30 : 30;
        const total = h * 60 + m + adj;
        slotTimes.night = {
          time: `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`,
          mins: total,
        };
      }
    }

    const slotOrder: ClinicalSlot[] = ["morning", "afternoon", "evening", "night"];

    let dayOffset = 0;
    while (list.length < count) {
      for (const slot of slotOrder) {
        const slotConfig = slotTimes[slot];
        // If today, check if at least 30 mins from now
        if (dayOffset === 0 && slotConfig.mins < currentMins + 30) {
          continue; // Skip past or too close slot
        }

        const targetDate = new Date();
        targetDate.setDate(targetDate.getDate() + dayOffset);
        const yyyy = targetDate.getFullYear();
        const mm = String(targetDate.getMonth() + 1).padStart(2, "0");
        const dd = String(targetDate.getDate()).padStart(2, "0");
        const dateStr = `${yyyy}-${mm}-${dd}`;

        const dayLabel =
          dayOffset === 0 ? "Today" : dayOffset === 1 ? "Tomorrow" : `Day ${dayOffset + 1}`;

        const displayLabel = `${dayLabel} ${slot}, ${mealRelation} food`;

        list.push({
          id: `dose-${dayOffset}-${slot}-${Date.now()}-${list.length}`,
          slot,
          timeStr: slotConfig.time,
          mealRelation,
          dayLabel,
          dateStr,
          displayLabel,
        });

        if (list.length >= count) break;
      }
      dayOffset++;
    }

    return list;
  };

  const handleTabletsPerDoseChange = (groupIndex: number, val: number) => {
    const group = tabletGroups[groupIndex];
    onUpdateTabletGroup(groupIndex, {
      ...group,
      tabletsPerDose: val,
    });
  };

  const handleFrequencyChange = (groupIndex: number, freq: DoseFrequency) => {
    const group = tabletGroups[groupIndex];
    const option = FREQUENCY_OPTIONS.find((f) => f.code === freq);
    const count = option ? option.dosesPerDay : 1;
    const newSchedule =
      freq === "SOS"
        ? []
        : generateDoses(count, group.schedule[0]?.mealRelation || "after");
    onUpdateTabletGroup(groupIndex, {
      ...group,
      frequency: freq,
      totalDoses: count,
      schedule: newSchedule,
    });
    setActivePopover(null);
  };

  const handleUpdateDoseItem = (
    groupIndex: number,
    doseIndex: number,
    updates: Partial<ScheduledDoseItem>
  ) => {
    const group = tabletGroups[groupIndex];
    const current = group.schedule[doseIndex];
    const updated = { ...current, ...updates };
    updated.displayLabel = `${updated.dayLabel} ${updated.slot}, ${updated.mealRelation} food`;

    const newSchedule = [...group.schedule];
    newSchedule[doseIndex] = updated;

    onUpdateTabletGroup(groupIndex, {
      ...group,
      schedule: newSchedule,
    });
  };

  const handleRemoveDose = (groupIndex: number, doseIndex: number) => {
    const group = tabletGroups[groupIndex];
    if (group.schedule.length <= 1) return;
    const newSchedule = group.schedule.filter((_, idx) => idx !== doseIndex);
    onUpdateTabletGroup(groupIndex, {
      ...group,
      totalDoses: newSchedule.length,
      schedule: newSchedule,
    });
    setActivePopover(null);
  };

  const handleAddDoseToGroup = (groupIndex: number) => {
    const group = tabletGroups[groupIndex];
    if (group.schedule.length >= 7) return;
    const count = group.schedule.length + 1;
    const newSchedule = generateDoses(count, group.schedule[0]?.mealRelation || "after");
    onUpdateTabletGroup(groupIndex, {
      ...group,
      totalDoses: count,
      schedule: newSchedule,
    });
    setActivePopover(null);
  };

  return (
    <div className="w-full flex flex-col space-y-6 select-none font-sans text-[#0F1B33]">
      {/* 1. PROBLEM SECTION */}
      <div
        id="primary-problem-section"
        className={`p-5 sm:p-6 rounded-2xl bg-white border shadow-[0_2px_10px_rgba(15,27,51,0.03)] transition-colors ${
          problemError ? "border-rose-300 ring-1 ring-rose-200" : "border-black/[0.06]"
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
            PRIMARY SYMPTOMS / PROBLEM
          </div>
          {problemError && (
            <span className="text-[12px] font-medium text-[#B91C1C]">
              {problemError}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PROBLEM_OPTIONS.map((prob) => {
            const isSelected = selectedProblems.includes(prob);
            return (
              <button
                key={prob}
                type="button"
                onClick={() => onToggleProblem(prob)}
                className={`h-9 px-3.5 rounded-xl text-[13px] font-medium transition-all active:scale-95 cursor-pointer border ${
                  isSelected
                    ? "bg-[#0F1B33] text-white border-[#0F1B33] shadow-sm"
                    : "bg-white text-[#0F1B33] border-black/10 hover:bg-neutral-50"
                }`}
              >
                {prob}
              </button>
            );
          })}
        </div>

        {/* Always-visible Other Problem input box (replaces Other button) */}
        <div className="mt-3 max-w-[460px]">
          <input
            type="text"
            placeholder="Other problem (type any custom symptom or diagnosis)"
            value={otherProblemText}
            onChange={(e) => onChangeOtherText(e.target.value)}
            className="w-full h-10 px-3.5 text-[13px] border border-[#E5E7EB] rounded-xl bg-neutral-50/50 text-[#0F1B33] placeholder-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#1D4ED8] transition-colors"
          />
        </div>
      </div>

      {/* 2. TABLETS SECTION (Tablet 1 to Tablet 4) */}
      <div className="space-y-4">
        <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
          MEDICATION SCHEDULE
        </div>

        {tabletGroups.map((group, groupIdx) => {
          const isMissingName = Boolean(tabletError && !group.tabletName.trim());
          const isMissingFreq = Boolean(tabletError && group.tabletName.trim() && !group.frequency);
          return (
          <div
            key={group.id}
            id={`tablet-card-${groupIdx}`}
            className={`p-5 sm:p-6 rounded-2xl bg-white border shadow-[0_2px_12px_rgba(15,27,51,0.03)] space-y-4 transition-colors ${
              isMissingName || isMissingFreq
                ? "border-rose-400 ring-1 ring-rose-200"
                : "border-black/[0.06]"
            }`}
          >
            {/* Header: Plain Tablet Name Input with Fast Similarity Search + Optional Remove */}
            <div className="flex items-start justify-between gap-3">
              <div
                className="flex-1 max-w-[460px] relative"
                ref={activeSearchGroupIdx === groupIdx ? searchContainerRef : undefined}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
                    TABLET NAME
                  </label>
                  {isMissingName && (
                    <span className="text-[12px] font-medium text-[#B91C1C]">
                      Tablet name is not given
                    </span>
                  )}
                </div>
                {(() => {
                  const searchOut =
                    activeSearchGroupIdx === groupIdx && group.tabletName.trim().length > 0
                      ? searchMedicines(medicineCatalog, group.tabletName, 14)
                      : { results: [], totalMatches: 0 };

                  return (
                    <>
                      <input
                        type="text"
                        placeholder="Type tablet name to search (e.g. STU, PARA)..."
                        value={group.tabletName}
                        onFocus={() => {
                          if (group.tabletName.trim().length > 0 && !group.medicineId) {
                            setActiveSearchGroupIdx(groupIdx);
                          }
                        }}
                        onChange={(e) => handleTabletNameChange(groupIdx, e.target.value)}
                        onKeyDown={(e) => {
                          if (activeSearchGroupIdx !== groupIdx || searchOut.results.length === 0) return;
                          if (e.key === "ArrowDown") {
                            e.preventDefault();
                            setHighlightedResultIdx((prev) =>
                              Math.min(searchOut.results.length - 1, prev + 1)
                            );
                          } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            setHighlightedResultIdx((prev) => Math.max(0, prev - 1));
                          } else if (e.key === "Enter") {
                            e.preventDefault();
                            const picked = searchOut.results[highlightedResultIdx]?.item;
                            if (picked) handleSelectMedicine(groupIdx, picked);
                          } else if (e.key === "Escape") {
                            setActiveSearchGroupIdx(null);
                          }
                        }}
                        className={`w-full h-10 px-3.5 text-[14px] font-medium border rounded-[8px] bg-neutral-50/50 text-[#0F1B33] placeholder-[#9CA3AF] focus:outline-none focus:bg-white transition-colors ${
                          isMissingName
                            ? "border-rose-400 focus:border-rose-500"
                            : "border-[#E5E7EB] focus:border-[#1D4ED8]"
                        }`}
                      />

                      {activeSearchGroupIdx === groupIdx && searchOut.results.length > 0 && (
                        <div className="absolute left-0 right-0 top-[68px] z-50 rounded-xl border border-[#E5E7EB] bg-white shadow-xl overflow-hidden">
                          <div className="px-3 py-1.5 bg-slate-50 border-b border-[#E5E7EB] flex items-center justify-between text-[11px] text-[#6B7280]">
                            <span>
                              {searchOut.totalMatches > searchOut.results.length
                                ? `Showing top ${searchOut.results.length} of ${searchOut.totalMatches} matching tablets`
                                : `${searchOut.totalMatches} matching tablet${searchOut.totalMatches === 1 ? "" : "s"}`}
                            </span>
                            <span className="font-medium text-[#1D4ED8]">Tap to select</span>
                          </div>
                          <div className="max-h-60 overflow-y-auto divide-y divide-black/[0.04]">
                            {searchOut.results.map((res, rIdx) => {
                              const isHighlighted = rIdx === highlightedResultIdx;
                              return (
                                <button
                                  key={res.item.id}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    handleSelectMedicine(groupIdx, res.item);
                                  }}
                                  className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                    isHighlighted ? "bg-[#F0F7FF]" : "hover:bg-slate-50"
                                  }`}
                                >
                                  <span className="text-[13px] font-semibold text-[#0F1B33] truncate">
                                    {res.item.name}
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-neutral-100 text-[#6B7280]">
                                      {res.item.default_form || "tablet"}
                                    </span>
                                    {res.matchType === "fuzzy" && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-[#1D4ED8] font-medium">
                                        similar
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {groupIdx > 0 && (
                <button
                  type="button"
                  onClick={() => onRemoveTabletGroup(groupIdx)}
                  className="mt-6 text-[12px] font-sans text-[#B91C1C] hover:underline cursor-pointer shrink-0"
                >
                  Remove
                </button>
              )}
            </div>

            {/* FREQUENCY (OD, BID, TID, QID, SOS) */}
            <div
              className={`rounded-xl transition-all ${
                justSelectedGroupIdx === groupIdx
                  ? "ring-2 ring-[#1D4ED8]/40 bg-[#F0F7FF]/50 p-2 -m-2"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
                  DOSAGE FREQUENCY
                </div>
                {justSelectedGroupIdx === groupIdx ? (
                  <span className="text-[11px] font-semibold text-[#1D4ED8]">
                    Select dose frequency &rarr;
                  </span>
                ) : isMissingFreq ? (
                  <span className="text-[12px] font-medium text-[#B91C1C]">
                    Please select dosage frequency
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {FREQUENCY_OPTIONS.map((opt) => {
                  const isSel = group.frequency === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => handleFrequencyChange(groupIdx, opt.code)}
                      className={`h-11 px-3.5 rounded-[8px] transition-colors cursor-pointer border flex flex-col items-center justify-center min-w-[76px] ${
                        isSel
                          ? "bg-[#1D4ED8] text-white border-[#1D4ED8]"
                          : "bg-white text-[#0F1B33] border-[#E5E7EB] hover:bg-slate-50"
                      }`}
                    >
                      <span className="text-[14px] font-semibold leading-tight">
                        {opt.label}
                      </span>
                      <span
                        className={`text-[10px] leading-tight mt-0.5 ${
                          isSel ? "text-blue-100" : "text-[#6B7280]"
                        }`}
                      >
                        {opt.sublabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SCHEDULE STRIP (hidden until frequency is selected, and hidden for SOS) */}
            {group.frequency === null ? (
              <div className="text-[12px] text-[#6B7280]">
                Select a dosage frequency above (OD, BID, TID, QID, or SOS).
              </div>
            ) : group.frequency === "SOS" ? (
              <div className="rounded-lg border border-[#E5E7EB] bg-neutral-50/70 px-3.5 py-2.5 text-[12px] text-[#4B5563]">
                <span className="font-semibold text-[#0F1B33]">SOS (In need):</span>{" "}
                No scheduled alarms or red-light reminders. Shown on the student&apos;s phone as an as-needed tablet.
              </div>
            ) : (
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] mb-2">
                SCHEDULE
              </div>

              {/* Horizontal Strip of Tappable Segments */}
              <div className="flex flex-wrap items-center gap-2">
                {group.schedule.map((slotItem, doseIdx) => {
                  const isOpen =
                    activePopover?.groupIndex === groupIdx &&
                    activePopover?.doseIndex === doseIdx;

                  return (
                    <div key={slotItem.id} className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setActivePopover(
                            isOpen ? null : { groupIndex: groupIdx, doseIndex: doseIdx }
                          )
                        }
                        className={`h-9 px-3.5 rounded-[6px] text-[13px] border font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isOpen
                            ? "border-[#1D4ED8] bg-[#F0F7FF] text-[#1D4ED8]"
                            : "border-[#E5E7EB] bg-white text-[#0F1B33] hover:bg-slate-50"
                        }`}
                      >
                        <span>{slotItem.displayLabel}</span>
                        <span className="text-[11px] text-[#6B7280]">
                          ({slotItem.timeStr})
                        </span>
                      </button>

                      {/* Schedule Edit Popover */}
                      {isOpen && (
                        <div className="absolute top-[42px] left-0 z-40 w-64 bg-white border border-[#E5E7EB] rounded-[8px] shadow-xl p-3 space-y-3">
                          <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-1.5">
                            <span className="text-[12px] font-semibold text-[#0F1B33]">
                              Edit Dose #{doseIdx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActivePopover(null)}
                              className="text-[14px] text-[#6B7280] hover:text-[#0F1B33]"
                            >
                              ×
                            </button>
                          </div>

                          {/* Slot selection */}
                          <div className="space-y-1">
                            <label className="text-[11px] text-[#6B7280] uppercase tracking-wider font-semibold">
                              SLOT
                            </label>
                            <div className="grid grid-cols-2 gap-1 text-[12px]">
                              {(["morning", "afternoon", "evening", "night"] as const).map(
                                (sl) => (
                                  <button
                                    key={sl}
                                    type="button"
                                    onClick={() =>
                                      handleUpdateDoseItem(groupIdx, doseIdx, { slot: sl })
                                    }
                                    className={`py-1 px-2 rounded-[4px] capitalize border ${
                                      slotItem.slot === sl
                                        ? "bg-[#1D4ED8] text-white border-[#1D4ED8]"
                                        : "bg-white text-[#0F1B33] border-[#E5E7EB]"
                                    }`}
                                  >
                                    {sl}
                                  </button>
                                )
                              )}
                            </div>
                          </div>

                          {/* Meal Relation Toggle: Before / After food */}
                          <div className="space-y-1">
                            <label className="text-[11px] text-[#6B7280] uppercase tracking-wider font-semibold">
                              MEAL RELATION
                            </label>
                            <div className="grid grid-cols-2 gap-1 text-[12px]">
                              {(["after", "before"] as const).map((rel) => (
                                <button
                                  key={rel}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateDoseItem(groupIdx, doseIdx, {
                                      mealRelation: rel,
                                    })
                                  }
                                  className={`py-1 px-2 rounded-[4px] capitalize border ${
                                    slotItem.mealRelation === rel
                                      ? "bg-[#1D4ED8] text-white border-[#1D4ED8]"
                                      : "bg-white text-[#0F1B33] border-[#E5E7EB]"
                                  }`}
                                >
                                  {rel} food
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Custom time input */}
                          <div className="space-y-1">
                            <label className="text-[11px] text-[#6B7280] uppercase tracking-wider font-semibold">
                              CUSTOM TIME (HH:MM)
                            </label>
                            <input
                              type="time"
                              value={slotItem.timeStr}
                              onChange={(e) =>
                                handleUpdateDoseItem(groupIdx, doseIdx, {
                                  timeStr: e.target.value,
                                })
                              }
                              className="w-full h-7 px-2 text-[12px] border border-[#E5E7EB] rounded-[4px]"
                            />
                          </div>

                          {/* Popover Actions: Remove dose / Add dose */}
                          <div className="pt-1.5 border-t border-[#E5E7EB] flex items-center justify-between text-[12px]">
                            {group.schedule.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveDose(groupIdx, doseIdx)}
                                className="text-[#B91C1C] hover:underline"
                              >
                                Remove dose
                              </button>
                            ) : <div />}

                            {group.schedule.length < 7 && (
                              <button
                                type="button"
                                onClick={() => handleAddDoseToGroup(groupIdx)}
                                className="text-[#1D4ED8] font-medium hover:underline"
                              >
                                + Add dose
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            )}
          </div>
          );
        })}

        {/* Add Another Tablet (clear + button, max 4) */}
        {tabletGroups.length < 4 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onAddTabletGroup}
              className="h-10 px-4 rounded-xl border border-dashed border-[#1D4ED8]/40 bg-[#F0F7FF]/50 hover:bg-[#F0F7FF] text-[13px] font-sans font-semibold text-[#1D4ED8] inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <span className="text-[16px] leading-none">+</span>
              <span>Add another tablet (up to 4)</span>
            </button>
          </div>
        )}
      </div>

      <div className="border-t border-[#E5E7EB]" />

      {/* 3. FOLLOW-UP SECTION */}
      <div>
        <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280] mb-2.5">
          FOLLOW-UP
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "none", label: "None" },
            { id: "tomorrow", label: "Tomorrow" },
            { id: "day_after", label: "Day after" },
            { id: "custom", label: "Pick date" },
          ].map((btn) => {
            const isSel = followUp === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => onChangeFollowUp(btn.id)}
                className={`h-8 px-4 rounded-[6px] text-[13px] font-medium transition-colors cursor-pointer border ${
                  isSel
                    ? "bg-[#1D4ED8] text-white border-[#1D4ED8]"
                    : "bg-white text-[#0F1B33] border-[#E5E7EB] hover:bg-slate-50"
                }`}
              >
                {btn.label}
              </button>
            );
          })}

          {followUp === "custom" && (
            <input
              type="date"
              value={customFollowUpDate}
              onChange={(e) => onChangeFollowUp("custom", e.target.value)}
              className="h-8 px-2 text-[12px] border border-[#E5E7EB] rounded-[6px] text-[#0F1B33]"
            />
          )}
        </div>
      </div>
    </div>
  );
}

