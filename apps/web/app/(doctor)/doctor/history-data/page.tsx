"use client";

import React, { useState, useEffect } from "react";
import { Search, PlusCircle, CheckCircle2, ClipboardList } from "lucide-react";

interface HistoryEntry {
  id: string;
  visit_date: string;
  problem_category: string;
  clinical_notes: string;
  status: string;
  students?: {
    roll_number: string;
    name: string;
    branch: string;
  };
}

interface StudentSummary {
  id: string;
  roll_number: string;
  name: string;
  branch: string;
  year: number;
  allergies?: string[];
}

export default function DoctorHistoryDataPage() {
  const [rollSearch, setRollSearch] = useState("");
  const [student, setStudent] = useState<StudentSummary | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Feed history form
  const [visitDate, setVisitDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [problemCategory, setProblemCategory] = useState("");
  const [clinicalNotes, setClinicalNotes] = useState("");
  const [allergiesText, setAllergiesText] = useState("");
  const [outcome, setOutcome] = useState<"completed" | "recovered">("completed");
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadRecent = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/doctor/history-data", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setHistory(Array.isArray(data.history) ? data.history : []);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadRecent();
  }, []);

  const handleLookupStudent = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = rollSearch.trim().toUpperCase();
    setFeedback(null);
    if (!clean) {
      setStudent(null);
      loadRecent();
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch(`/api/doctor/history-data?roll=${encodeURIComponent(clean)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setStudent(null);
        setHistory([]);
        setFeedback({ type: "error", text: data.error || "Student not found." });
        return;
      }
      setStudent(data.student);
      setAllergiesText(Array.isArray(data.student?.allergies) ? data.student.allergies.join(", ") : "");
      setHistory(Array.isArray(data.history) ? data.history : []);
    } catch {
      setFeedback({ type: "error", text: "Network error while looking up student." });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetRoll = (student?.roll_number || rollSearch).trim().toUpperCase();
    if (!targetRoll || !problemCategory.trim()) {
      setFeedback({ type: "error", text: "Enter Roll Number and Problem / Diagnosis." });
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/doctor/history-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roll_number: targetRoll,
          visit_date: visitDate,
          problem_category: problemCategory.trim(),
          clinical_notes: clinicalNotes.trim(),
          outcome,
          allergies: allergiesText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.error || "Could not save history entry." });
        return;
      }
      setFeedback({
        type: "success",
        text: `History added for ${data.student_name} (${data.roll_number}).`,
      });
      setProblemCategory("");
      setClinicalNotes("");
      await handleLookupStudent();
    } catch {
      setFeedback({ type: "error", text: "Network error while saving history." });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-8 py-8 space-y-6">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#666664]">
          STUDENT MEDICAL ARCHIVE
        </div>
        <h1 className="font-serif text-[28px] font-semibold text-[#0F1B33] tracking-tight">
          History Data
        </h1>
        <p className="text-[13px] text-[#666664] mt-1">
          Feed and review each student&apos;s past medical history, diagnoses, and allergies without creating active alarms.
        </p>
      </div>

      {/* Student Roll Lookup */}
      <form
        onSubmit={handleLookupStudent}
        className="p-4 rounded-2xl bg-white border border-black/[0.08] flex flex-wrap items-center gap-3 shadow-sm"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#666664] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Enter Student Roll Number (e.g. 23B21A4565)..."
            value={rollSearch}
            onChange={(e) => setRollSearch(e.target.value.toUpperCase())}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-black/10 bg-[#FAF9F5] text-[13px] font-mono text-[#0F1B33] focus:outline-none focus:bg-white focus:border-black"
          />
        </div>
        <button
          type="submit"
          disabled={isLoading}
          className="h-10 px-5 rounded-xl bg-[#0F1B33] text-white text-[13px] font-semibold hover:bg-black disabled:opacity-50 cursor-pointer"
        >
          {isLoading ? "Searching..." : "Find Student"}
        </button>
      </form>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl text-[13px] font-medium border flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {student && (
        <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-black/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[16px] font-semibold text-[#0F1B33]">{student.name}</div>
            <div className="text-[12px] text-[#666664] font-mono mt-0.5">
              {student.roll_number} &bull; {student.branch || "—"} &bull; Year {student.year}
            </div>
          </div>
          <div className="text-[12px] text-[#475569]">
            <span className="font-semibold">Allergies:</span>{" "}
            {student.allergies && student.allergies.length > 0 ? student.allergies.join(", ") : "None recorded"}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Feed Past History Form */}
        <form
          onSubmit={handleSaveHistory}
          className="lg:col-span-5 p-5 rounded-2xl bg-white border border-black/[0.08] shadow-sm space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#0F1B33]">
            <PlusCircle className="w-4 h-4" />
            <span>Feed Student History</span>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
              Visit / Record Date
            </label>
            <input
              type="date"
              value={visitDate}
              onChange={(e) => setVisitDate(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border border-black/10 bg-[#FAF9F5] text-[13px] text-[#0F1B33]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
              Problem / Diagnosis
            </label>
            <input
              type="text"
              placeholder="e.g. Viral Fever, Migraine, Asthma history"
              value={problemCategory}
              onChange={(e) => setProblemCategory(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border border-black/10 bg-[#FAF9F5] text-[13px] text-[#0F1B33]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
              Past Medicines & Clinical Notes
            </label>
            <textarea
              rows={3}
              placeholder="Medicines given, dosage, or past clinical notes..."
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
              className="w-full p-3 rounded-xl border border-black/10 bg-[#FAF9F5] text-[13px] text-[#0F1B33]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
              Known Allergies (comma-separated, optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Penicillin, Sulfa"
              value={allergiesText}
              onChange={(e) => setAllergiesText(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border border-black/10 bg-[#FAF9F5] text-[13px] text-[#0F1B33]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
              Status Tag
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOutcome("completed")}
                className={`h-8 px-3 rounded-lg text-[12px] font-medium border cursor-pointer ${
                  outcome === "completed"
                    ? "bg-[#0F1B33] text-white border-[#0F1B33]"
                    : "bg-white text-[#0F1B33] border-black/10"
                }`}
              >
                Completed
              </button>
              <button
                type="button"
                onClick={() => setOutcome("recovered")}
                className={`h-8 px-3 rounded-lg text-[12px] font-medium border cursor-pointer ${
                  outcome === "recovered"
                    ? "bg-[#0F1B33] text-white border-[#0F1B33]"
                    : "bg-white text-[#0F1B33] border-black/10"
                }`}
              >
                Recovered
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full h-10 rounded-xl bg-[#0F1B33] text-white text-[13px] font-semibold hover:bg-black disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? "Saving..." : "Save History Record"}
          </button>
        </form>

        {/* History List */}
        <div className="lg:col-span-7 p-5 rounded-2xl bg-white border border-black/[0.08] shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[#0F1B33]">
              <ClipboardList className="w-4 h-4" />
              <span>{student ? `History for ${student.roll_number}` : "Recent Clinical History"}</span>
            </div>
            <span className="text-[11px] font-mono text-[#666664]">{history.length} entries</span>
          </div>

          {history.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#666664]">
              No history entries found.
            </div>
          ) : (
            <div className="divide-y divide-black/[0.06] max-h-[520px] overflow-y-auto">
              {history.map((h) => (
                <div key={h.id} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[13px] font-semibold text-[#0F1B33]">
                      {h.problem_category || "Consultation"}
                      {h.students && (
                        <span className="ml-2 font-normal text-[#666664]">
                          &bull; {h.students.name} ({h.students.roll_number})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-medium capitalize">
                        {h.status}
                      </span>
                      <span className="font-mono text-[#666664]">
                        {new Date(h.visit_date).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                  </div>
                  {h.clinical_notes && (
                    <p className="text-[12px] text-[#475569]">{h.clinical_notes}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
