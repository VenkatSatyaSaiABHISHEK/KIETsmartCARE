"use client";

import React from "react";
import { StudentFullProfile, VisitHistoryEntry } from "@/lib/doctor/types";

interface StudentCardProps {
  student: StudentFullProfile & {
    residence_type?: string;
    room_number?: string | null;
  };
  recentVisits?: VisitHistoryEntry[];
}

export function StudentCard({ student, recentVisits = [] }: StudentCardProps) {
  // Initials fallback
  const initials = student.name
    .split(" ")
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  // Allergies display check
  const allergiesList = Array.isArray(student.allergies) ? student.allergies : [];
  const validAllergies = allergiesList.filter(
    (a) => a && !a.toLowerCase().includes("nkda") && !a.toLowerCase().includes("none")
  );

  const residenceLabel =
    student.residence_type === "day_scholar"
      ? "Day scholar"
      : student.residence_type === "hostler"
      ? "Hostler"
      : student.hostel_status === "Day Scholar"
      ? "Day scholar"
      : "Hostler";

  const roomValue = student.room_number || null;

  return (
    <div className="w-full flex flex-col space-y-6 select-none">
      {/* 1. Soft Elevated Clinical Passport Panel */}
      <div className="p-6 sm:p-7 rounded-2xl bg-white border border-black/[0.06] shadow-[0_4px_20px_rgba(15,27,51,0.04),0_1px_3px_rgba(15,27,51,0.02)] flex flex-col transition-shadow hover:shadow-[0_8px_30px_rgba(15,27,51,0.06),0_2px_4px_rgba(15,27,51,0.02)]">
        {/* Photo + Name + Roll */}
        <div className="flex items-center gap-4 mb-5">
          {student.avatar_url ? (
            <img
              src={student.avatar_url}
              alt={student.name}
              className="w-16 h-16 rounded-2xl object-cover bg-neutral-100 border border-black/[0.06] shadow-sm shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-neutral-100 text-[#0F1B33] font-serif text-[22px] font-bold flex items-center justify-center shrink-0 border border-black/[0.06] shadow-sm">
              {initials}
            </div>
          )}

          <div className="min-w-0">
            <h2 className="font-serif text-[26px] sm:text-[28px] font-semibold leading-tight text-[#0F1B33] tracking-tight truncate">
              {student.name}
            </h2>
            <div className="flex items-center gap-2 mt-1">
              <span className="font-mono text-[12px] font-semibold text-[#0F1B33] bg-neutral-100 px-2 py-0.5 rounded-md tabular-nums border border-neutral-200">
                {student.roll_number}
              </span>
              <span className="text-[11px] font-medium text-neutral-500">
                {residenceLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Key-Value Details with Soft Hairline Dividers */}
        <div className="divide-y divide-black/[0.04] text-[13px] font-sans">
          {student.branch && (
            <div className="py-2.5 flex justify-between items-baseline gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] shrink-0">
                BRANCH
              </span>
              <span className="text-[#0F1B33] font-medium text-right truncate">
                {student.branch}
              </span>
            </div>
          )}

          {student.year && (
            <div className="py-2.5 flex justify-between items-baseline gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] shrink-0">
                YEAR
              </span>
              <span className="text-[#0F1B33] font-medium text-right tabular-nums">
                {student.year}th Year
              </span>
            </div>
          )}

          <div className="py-2.5 flex justify-between items-baseline gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] shrink-0">
              RESIDENCE
            </span>
            <span className="text-[#0F1B33] font-medium text-right">
              {residenceLabel} {roomValue ? `· Room ${roomValue}` : ""}
            </span>
          </div>

          {student.phone && (
            <div className="py-2.5 flex justify-between items-baseline gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280] shrink-0">
                PHONE
              </span>
              <span className="font-mono text-[13px] text-[#0F1B33] font-medium text-right tabular-nums">
                {student.phone}
              </span>
            </div>
          )}
        </div>

        {/* High-Impact Allergy Alert Banner with Pulse Beacon */}
        {validAllergies.length > 0 && (
          <div className="mt-4 p-3.5 rounded-xl bg-rose-50/90 border border-rose-200 flex items-start gap-2.5 shadow-sm">
            <span className="relative flex h-2.5 w-2.5 mt-1 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-600" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-800">
                KNOWN CLINICAL ALLERGY
              </div>
              <div className="text-[13px] font-semibold text-rose-950 mt-0.5 truncate">
                {validAllergies.join(", ")}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. Recent Visits (Soft Card with Subtle Badges) */}
      <div className="p-6 rounded-2xl bg-white border border-black/[0.06] shadow-[0_2px_8px_rgba(15,27,51,0.03)]">
        <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280] mb-3">
          RECENT VISITS
        </div>

        {recentVisits.length === 0 ? (
          <div className="text-[13px] font-sans text-[#6B7280] py-1">
            No previous campus visits on record.
          </div>
        ) : (
          <div className="divide-y divide-black/[0.04] text-[13px] font-sans">
            {recentVisits.slice(0, 3).map((v) => (
              <div key={v.id} className="py-2.5 flex items-center justify-between text-[#0F1B33]">
                <div className="min-w-0">
                  <div className="font-medium text-[#0F1B33] truncate">
                    {v.problem_category}
                  </div>
                  <div className="text-[11px] font-mono text-[#6B7280] mt-0.5">
                    {v.date}
                  </div>
                </div>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 capitalize shrink-0">
                  {v.outcome}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

