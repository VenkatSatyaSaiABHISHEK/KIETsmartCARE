"use client";

import React, { useState, useRef, useEffect } from "react";
import * as XLSX from "xlsx";
import { ArrowLeft, Plus, Trash2, Users, Sparkles, CheckCircle2, FileSpreadsheet, Download, UploadCloud } from "lucide-react";

const BRANCHES = ["AIDS", "CSC", "CSM", "CAI", "CSD"] as const;
const YEARS = [1, 2, 3, 4] as const;

interface StudentDraft {
  id: string;
  name: string;
  roll_number: string;
  branch: string;
  year: number;
  residence_type: "day_scholar" | "hostler";
  room_number: string;
}

interface QuickAddStudentsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: { total: number; hostlers: number; dayScholars: number };
  onAdded: (stats: { total: number; hostlers: number; dayScholars: number }) => void;
}

function makeEmptyRow(branch = "AIDS", year = 1, residence: "day_scholar" | "hostler" = "day_scholar"): StudentDraft {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    roll_number: "",
    branch,
    year,
    residence_type: residence,
    room_number: "",
  };
}

export function QuickAddStudentsModal({
  isOpen,
  onClose,
  stats,
  onAdded,
}: QuickAddStudentsModalProps) {
  const [mode, setMode] = useState<"manual" | "auto" | "excel">("manual");
  const [excelFileName, setExcelFileName] = useState<string | null>(null);
  const [excelStudents, setExcelStudents] = useState<
    Array<{
      name: string;
      roll_number: string;
      branch: string;
      year: number;
      residence_type: "day_scholar" | "hostler";
      room_number: string;
    }>
  >([]);
  const [rows, setRows] = useState<StudentDraft[]>([makeEmptyRow()]);
  const [bulkText, setBulkText] = useState("");
  const [autoBranch, setAutoBranch] = useState<string>("AIDS");
  const [autoYear, setAutoYear] = useState<number>(1);
  const [autoResidence, setAutoResidence] = useState<"day_scholar" | "hostler">("day_scholar");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [recentAdded, setRecentAdded] = useState<Array<{ name: string; roll_number: string; branch: string; year: number }>>([]);
  const firstNameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (feedback?.type === "success") {
      const t = setTimeout(() => setFeedback(null), 2500);
      return () => clearTimeout(t);
    }
  }, [feedback]);

  if (!isOpen) return null;

  const updateRow = (idx: number, patch: Partial<StudentDraft>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    const last = rows[rows.length - 1];
    setRows((prev) => [
      ...prev,
      makeEmptyRow(last?.branch || "AIDS", last?.year || 1, last?.residence_type || "day_scholar"),
    ]);
  };

  const removeRow = (idx: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveManual = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const validRows = rows.filter((r) => r.name.trim() && r.roll_number.trim());
    if (validRows.length === 0) {
      setFeedback({ type: "error", text: "Please enter Name and Roll Number." });
      return;
    }
    const missingRoomRow = validRows.find(
      (r) => r.residence_type === "hostler" && !r.room_number.trim()
    );
    if (missingRoomRow) {
      setFeedback({
        type: "error",
        text: `Please enter Room Number for Hostler (${missingRoomRow.roll_number.trim().toUpperCase()}).`,
      });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/students/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ students: validRows }),
      });
      const data = await res.json();
      if (data.stats) onAdded(data.stats);

      if (data.addedCount > 0) {
        const skippedSet = new Set<string>(data.skippedRolls || []);
        const addedItems = validRows
          .filter((r) => !skippedSet.has(r.roll_number.trim().toUpperCase()))
          .map((r) => ({
            name: r.name.trim(),
            roll_number: r.roll_number.trim().toUpperCase(),
            branch: r.branch,
            year: r.year,
          }));
        setRecentAdded((prev) => [...addedItems, ...prev].slice(0, 12));

        const skippedMsg =
          data.skippedRolls?.length > 0
            ? ` (Skipped existing: ${data.skippedRolls.join(", ")})`
            : "";
        setFeedback({
          type: "success",
          text: `Saved ${data.addedCount} student${data.addedCount > 1 ? "s" : ""}${skippedMsg}. Ready for next entry.`,
        });

        const last = validRows[validRows.length - 1];
        setRows([makeEmptyRow(last.branch, last.year, last.residence_type)]);
        setTimeout(() => firstNameInputRef.current?.focus(), 30);
      } else {
        setFeedback({
          type: "error",
          text:
            data.skippedRolls?.length > 0
              ? `Already registered: ${data.skippedRolls.join(", ")}`
              : data.errors?.[0] || data.error || "Could not add students.",
        });
      }
    } catch {
      setFeedback({ type: "error", text: "Network error while saving students." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveAuto = async () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setFeedback({ type: "error", text: "Paste or enter at least one line (Roll Number, Name)." });
      return;
    }

    const parsed = lines.map((line) => {
      const parts = line.split(/[,\t]+/).map((p) => p.trim());
      const first = parts[0] || "";
      const second = parts[1] || "";
      const firstIsRoll = /\d/.test(first);
      const roll_number = firstIsRoll ? first : second || first;
      const name = firstIsRoll ? second || `Student ${first}` : first;
      const branch = (parts[2] || autoBranch).toUpperCase();
      const year = parseInt(parts[3] || "", 10) || autoYear;
      const resRaw = (parts[4] || "").toLowerCase();
      const residence_type: "day_scholar" | "hostler" =
        resRaw.includes("host") ? "hostler" : resRaw.includes("day") ? "day_scholar" : autoResidence;
      const room_number = parts[5] || "";

      return { name, roll_number, branch, year, residence_type, room_number };
    });

    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/students/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ students: parsed }),
      });
      const data = await res.json();
      if (data.stats) onAdded(data.stats);

      if (data.addedCount > 0) {
        const skippedSet = new Set<string>(data.skippedRolls || []);
        const addedItems = parsed
          .filter((r) => !skippedSet.has(r.roll_number.trim().toUpperCase()))
          .map((r) => ({
            name: r.name,
            roll_number: r.roll_number.toUpperCase(),
            branch: r.branch,
            year: r.year,
          }));
        setRecentAdded((prev) => [...addedItems, ...prev].slice(0, 12));

        const skippedMsg =
          data.skippedRolls?.length > 0
            ? ` (Skipped existing: ${data.skippedRolls.join(", ")})`
            : "";
        setFeedback({
          type: "success",
          text: `Auto-added ${data.addedCount} student${data.addedCount > 1 ? "s" : ""}${skippedMsg}.`,
        });
        setBulkText("");
      } else {
        setFeedback({
          type: "error",
          text:
            data.skippedRolls?.length > 0
              ? `Already registered: ${data.skippedRolls.join(", ")}`
              : data.errors?.[0] || data.error || "Could not add students.",
        });
      }
    } catch {
      setFeedback({ type: "error", text: "Network error while auto-adding students." });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#FAF9F5] flex flex-col overflow-hidden">
      {/* Full-Screen Top Bar */}
      <header className="w-full border-b border-black/[0.06] bg-white/90 backdrop-blur-md px-6 sm:px-10 h-16 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 rounded-xl border border-black/10 bg-white text-[13px] font-medium text-[#1F1E1D] hover:bg-neutral-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="font-serif text-[18px] font-semibold text-[#1F1E1D] leading-tight">
              Add Students
            </h1>
            <p className="text-[11px] text-[#666664]">
              Press Enter to save and immediately add the next student
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode("manual");
              setFeedback(null);
            }}
            className={`h-8 px-3.5 rounded-lg text-[12px] font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
              mode === "manual"
                ? "bg-[#1F1E1D] text-white border-[#1F1E1D]"
                : "bg-white text-[#1F1E1D] border-black/10 hover:bg-neutral-50"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Add Students</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("auto");
              setFeedback(null);
            }}
            className={`h-8 px-3.5 rounded-lg text-[12px] font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
              mode === "auto"
                ? "bg-[#1F1E1D] text-white border-[#1F1E1D]"
                : "bg-white text-[#1F1E1D] border-black/10 hover:bg-neutral-50"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Auto Add Students</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("excel");
              setFeedback(null);
            }}
            className={`h-8 px-3.5 rounded-lg text-[12px] font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
              mode === "excel"
                ? "bg-[#1F1E1D] text-white border-[#1F1E1D]"
                : "bg-white text-[#1F1E1D] border-black/10 hover:bg-neutral-50"
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Import Excel</span>
          </button>
        </div>
      </header>

      {/* Main Full-Screen Workspace */}
      <main className="flex-1 overflow-y-auto px-6 py-8">
        <div className="w-full max-w-[880px] mx-auto space-y-6">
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

          {mode === "manual" ? (
            <form onSubmit={handleSaveManual} className="space-y-4">
              {rows.map((row, idx) => (
                <div
                  key={row.id}
                  className="p-5 sm:p-6 rounded-2xl bg-white border border-black/[0.08] shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#666664]">
                      Student {idx + 1}
                    </span>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        className="text-[12px] text-rose-600 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>

                  {/* Name & Roll Number */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1.5">
                        Name
                      </label>
                      <input
                        ref={idx === 0 ? firstNameInputRef : undefined}
                        autoFocus={idx === 0}
                        type="text"
                        placeholder="Student full name"
                        value={row.name}
                        onChange={(e) => updateRow(idx, { name: e.target.value })}
                        className="w-full h-10 px-3.5 rounded-xl border border-black/10 bg-[#FAF9F5]/60 text-[14px] text-[#1F1E1D] focus:outline-none focus:bg-white focus:border-black"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1.5">
                        Roll Number
                      </label>
                      <input
                        type="text"
                        placeholder="Roll number"
                        value={row.roll_number}
                        onChange={(e) =>
                          updateRow(idx, { roll_number: e.target.value.toUpperCase() })
                        }
                        className="w-full h-10 px-3.5 rounded-xl border border-black/10 bg-[#FAF9F5]/60 text-[14px] font-mono text-[#1F1E1D] focus:outline-none focus:bg-white focus:border-black"
                      />
                    </div>
                  </div>

                  {/* Branch & Year */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1.5">
                        Branch
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {BRANCHES.map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => updateRow(idx, { branch: b })}
                            className={`h-9 px-3 rounded-lg text-[12px] font-medium border cursor-pointer transition-colors ${
                              row.branch === b
                                ? "bg-[#1F1E1D] text-white border-[#1F1E1D]"
                                : "bg-white text-[#1F1E1D] border-black/10 hover:bg-neutral-50"
                            }`}
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1.5">
                        Year
                      </label>
                      <div className="flex gap-1.5">
                        {YEARS.map((y) => (
                          <button
                            key={y}
                            type="button"
                            onClick={() => updateRow(idx, { year: y })}
                            className={`w-10 h-9 rounded-lg text-[13px] font-medium border cursor-pointer transition-colors ${
                              row.year === y
                                ? "bg-[#1F1E1D] text-white border-[#1F1E1D]"
                                : "bg-white text-[#1F1E1D] border-black/10 hover:bg-neutral-50"
                            }`}
                          >
                            {y}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Day Scholar / Hostler & Room Number */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1.5">
                        Residence
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateRow(idx, { residence_type: "day_scholar", room_number: "" })
                          }
                          className={`h-9 px-3.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-colors ${
                            row.residence_type === "day_scholar"
                              ? "bg-[#1F1E1D] text-white border-[#1F1E1D]"
                              : "bg-white text-[#1F1E1D] border-black/10 hover:bg-neutral-50"
                          }`}
                        >
                          Day Scholar
                        </button>
                        <button
                          type="button"
                          onClick={() => updateRow(idx, { residence_type: "hostler" })}
                          className={`h-9 px-3.5 rounded-lg text-[12px] font-medium border cursor-pointer transition-colors ${
                            row.residence_type === "hostler"
                              ? "bg-[#1F1E1D] text-white border-[#1F1E1D]"
                              : "bg-white text-[#1F1E1D] border-black/10 hover:bg-neutral-50"
                          }`}
                        >
                          Hostler
                        </button>
                      </div>
                    </div>

                    {row.residence_type === "hostler" && (
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1.5">
                          Room Number
                        </label>
                        <input
                          type="text"
                          placeholder="Room number"
                          value={row.room_number}
                          onChange={(e) => updateRow(idx, { room_number: e.target.value })}
                          className="w-full h-9 px-3.5 rounded-lg border border-black/10 bg-[#FAF9F5]/60 text-[13px] text-[#1F1E1D] focus:outline-none focus:bg-white focus:border-black"
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={addRow}
                  className="h-10 px-4 rounded-xl border border-dashed border-black/20 bg-white text-[13px] font-medium text-[#1F1E1D] hover:bg-neutral-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add another student</span>
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-10 px-6 rounded-xl bg-[#1F1E1D] text-white text-[13px] font-semibold hover:bg-black disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  {isSubmitting
                    ? "Saving..."
                    : rows.length > 1
                    ? `Save All (${rows.length}) · Enter ↵`
                    : "Save & Next · Enter ↵"}
                </button>
              </div>
            </form>
          ) : mode === "auto" ? (
            <div className="p-6 rounded-2xl bg-white border border-black/[0.08] shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#FAF9F5] border border-black/[0.08]">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
                    Default Branch
                  </label>
                  <select
                    value={autoBranch}
                    onChange={(e) => setAutoBranch(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-black/10 bg-white text-[13px]"
                  >
                    {BRANCHES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
                    Default Year
                  </label>
                  <select
                    value={autoYear}
                    onChange={(e) => setAutoYear(Number(e.target.value))}
                    className="w-full h-9 px-2.5 rounded-lg border border-black/10 bg-white text-[13px]"
                  >
                    {YEARS.map((y) => (
                      <option key={y} value={y}>
                        Year {y}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
                    Default Residence
                  </label>
                  <select
                    value={autoResidence}
                    onChange={(e) => setAutoResidence(e.target.value as any)}
                    className="w-full h-9 px-2.5 rounded-lg border border-black/10 bg-white text-[13px]"
                  >
                    <option value="day_scholar">Day Scholar</option>
                    <option value="hostler">Hostler</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1.5">
                  Paste Students (one per line: Roll Number, Name)
                </label>
                <textarea
                  rows={8}
                  placeholder={"23B21A4501, Rahul Sharma\n23B21A4502, Priya Reddy"}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-black/10 bg-[#FAF9F5] text-[13px] font-mono text-[#1F1E1D] focus:outline-none focus:bg-white focus:border-black"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSaveAuto}
                  className="h-10 px-6 rounded-xl bg-[#1F1E1D] text-white text-[13px] font-semibold hover:bg-black disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  {isSubmitting ? "Adding..." : "Auto Add Students"}
                </button>
              </div>
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-white border border-black/[0.08] shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#1F1E1D] flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Import Students via Excel (.xlsx, .xls, .csv)</span>
                  </h2>
                  <p className="text-[12px] text-[#666664] mt-0.5">
                    Download the Excel template first, fill student details, and upload to enroll in bulk.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const sample = [
                        {
                          "Roll Number": "23B21A4501",
                          Name: "Rahul Sharma",
                          Branch: "AIDS",
                          Year: 2,
                          "Residence Type": "day_scholar",
                          "Room Number": "",
                        },
                        {
                          "Roll Number": "23B21A4502",
                          Name: "Priya Reddy",
                          Branch: "CSC",
                          Year: 2,
                          "Residence Type": "hostler",
                          "Room Number": "B-204",
                        },
                      ];
                      const ws = XLSX.utils.json_to_sheet(sample);
                      ws["!cols"] = [
                        { wch: 16 },
                        { wch: 24 },
                        { wch: 10 },
                        { wch: 8 },
                        { wch: 16 },
                        { wch: 14 },
                      ];
                      const wb = XLSX.utils.book_new();
                      XLSX.utils.book_append_sheet(wb, ws, "Students");
                      XLSX.writeFile(wb, "kiet_students_template.xlsx");
                    }}
                    className="h-9 px-3.5 rounded-xl border border-black/15 bg-white text-[12px] font-semibold text-[#1F1E1D] hover:bg-neutral-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Template</span>
                  </button>

                  <label className="h-9 px-4 rounded-xl bg-[#1F1E1D] text-white text-[12px] font-semibold hover:bg-black inline-flex items-center gap-1.5 cursor-pointer">
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Upload Excel</span>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setFeedback(null);
                        setExcelFileName(file.name);
                        try {
                          const buf = await file.arrayBuffer();
                          const wb = XLSX.read(buf, { type: "array" });
                          const sheet = wb.Sheets[wb.SheetNames[0]];
                          const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "" });
                          const parsed: typeof excelStudents = [];
                          for (const r of rawRows) {
                            const keys = Object.keys(r);
                            const findCol = (re: RegExp) => keys.find((k) => re.test(k.trim()));
                            const rollKey = findCol(/^(roll|roll.?number|roll.?no|reg.?no|id)$/i) || keys[0];
                            const nameKey = findCol(/^(name|student.?name|full.?name)$/i) || keys[1];
                            const branchKey = findCol(/^(branch|dept|department)$/i);
                            const yearKey = findCol(/^(year|yr)$/i);
                            const resKey = findCol(/^(residence|residence.?type|type|hostel)$/i);
                            const roomKey = findCol(/^(room|room.?number|room.?no)$/i);

                            const roll = String(r[rollKey] ?? "").trim().toUpperCase();
                            const name = String(r[nameKey] ?? "").trim();
                            if (!roll || !name) continue;

                            const rawRes = resKey ? String(r[resKey] ?? "").trim().toLowerCase() : "day_scholar";
                            const isHostler = rawRes.includes("hostel") || rawRes === "hostler";
                            parsed.push({
                              roll_number: roll,
                              name,
                              branch: (branchKey ? String(r[branchKey] ?? "AIDS") : "AIDS").trim().toUpperCase() || "AIDS",
                              year: Number(yearKey ? r[yearKey] : 1) || 1,
                              residence_type: isHostler ? "hostler" : "day_scholar",
                              room_number: isHostler && roomKey ? String(r[roomKey] ?? "").trim() : "",
                            });
                          }
                          if (parsed.length === 0) {
                            setFeedback({ type: "error", text: "No valid student rows found. Use Roll Number and Name columns." });
                            setExcelStudents([]);
                          } else {
                            setExcelStudents(parsed);
                          }
                        } catch (err: any) {
                          setFeedback({ type: "error", text: err?.message || "Failed to read Excel file." });
                          setExcelStudents([]);
                        } finally {
                          e.target.value = "";
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {excelStudents.length > 0 && (
                <div className="p-4 rounded-xl bg-[#FAF9F5] border border-black/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-[13px] text-[#1F1E1D]">
                      <strong>{excelFileName}</strong> &bull;{" "}
                      <span className="text-emerald-700 font-semibold">
                        {excelStudents.length} student{excelStudents.length === 1 ? "" : "s"} ready to import
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={async () => {
                        setIsSubmitting(true);
                        setFeedback(null);
                        try {
                          const res = await fetch("/api/students/quick-add", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ students: excelStudents }),
                          });
                          const data = await res.json();
                          if (data.stats) onAdded(data.stats);
                          if (data.addedCount > 0) {
                            const skippedMsg =
                              data.skippedRolls?.length > 0
                                ? ` (Skipped existing: ${data.skippedRolls.length})`
                                : "";
                            setFeedback({
                              type: "success",
                              text: `Imported ${data.addedCount} student${data.addedCount > 1 ? "s" : ""}${skippedMsg}.`,
                            });
                            setExcelStudents([]);
                            setExcelFileName(null);
                          } else {
                            setFeedback({
                              type: "error",
                              text:
                                data.skippedRolls?.length > 0
                                  ? `All ${data.skippedRolls.length} students were already registered.`
                                  : data.errors?.[0] || data.error || "Could not import students.",
                            });
                          }
                        } catch {
                          setFeedback({ type: "error", text: "Network error while importing Excel." });
                        } finally {
                          setIsSubmitting(false);
                        }
                      }}
                      className="h-9 px-5 rounded-xl bg-emerald-700 text-white text-[13px] font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                    >
                      {isSubmitting ? "Importing..." : `Import ${excelStudents.length} Students`}
                    </button>
                  </div>

                  <div className="max-h-52 overflow-y-auto rounded-lg border border-black/10 bg-white divide-y divide-black/5">
                    {excelStudents.slice(0, 100).map((s, idx) => (
                      <div key={`${s.roll_number}-${idx}`} className="px-3.5 py-2 flex items-center justify-between text-[12px]">
                        <div>
                          <span className="font-semibold text-[#1F1E1D]">{s.name}</span>
                          <span className="text-[#666664] ml-2 font-mono">{s.roll_number}</span>
                        </div>
                        <span className="text-[11px] text-[#666664]">
                          {s.branch} &bull; Y{s.year} &bull; {s.residence_type === "hostler" ? `Hostler (${s.room_number || "-"})` : "Day"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Recently Added in this session */}
          {recentAdded.length > 0 && (
            <div className="pt-4 border-t border-black/[0.06]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-2">
                Added in this session ({recentAdded.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {recentAdded.map((item, i) => (
                  <div
                    key={`${item.roll_number}-${i}`}
                    className="px-3 py-2 rounded-xl bg-white border border-black/[0.06] flex items-center justify-between text-[12px]"
                  >
                    <span className="font-medium text-[#1F1E1D] truncate">{item.name}</span>
                    <span className="font-mono text-[11px] text-[#666664] ml-2 shrink-0">
                      {item.roll_number}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Subtle, Tiny 3-Section Stats Box in Lower-Right Corner */}
      <div className="fixed bottom-4 right-4 z-50 bg-white/90 backdrop-blur-sm border border-black/10 rounded-lg overflow-hidden select-none shadow-sm">
        <div className="h-[2px] w-full bg-[#1F1E1D]" />
        <div className="grid grid-cols-3 divide-x divide-black/[0.08]">
          <div className="px-2.5 py-1 text-center">
            <div className="text-[11px] font-mono font-semibold text-[#1F1E1D] tabular-nums leading-tight">
              {stats.total}
            </div>
            <div className="text-[8px] font-medium uppercase tracking-wider text-[#666664]">
              Total
            </div>
          </div>
          <div className="px-2.5 py-1 text-center">
            <div className="text-[11px] font-mono font-semibold text-[#1F1E1D] tabular-nums leading-tight">
              {stats.hostlers}
            </div>
            <div className="text-[8px] font-medium uppercase tracking-wider text-[#666664]">
              Hostel
            </div>
          </div>
          <div className="px-2.5 py-1 text-center">
            <div className="text-[11px] font-mono font-semibold text-[#1F1E1D] tabular-nums leading-tight">
              {stats.dayScholars}
            </div>
            <div className="text-[8px] font-medium uppercase tracking-wider text-[#666664]">
              Day
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
