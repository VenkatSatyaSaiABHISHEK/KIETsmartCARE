"use client";

import React, { useState, useEffect, useMemo } from "react";
import * as XLSX from "xlsx";
import {
  ArrowLeft,
  Pill,
  UploadCloud,
  Download,
  CheckCircle2,
  FileSpreadsheet,
  Search,
  Plus,
} from "lucide-react";
import { searchMedicines } from "@/lib/doctor/medicine-search";

interface MedicineRow {
  id: string;
  name: string;
  default_form: string;
  created_at?: string;
}

interface ParsedMedicineItem {
  name: string;
  default_form: string;
}

interface UploadEnclosure {
  uploadedCount: number;
  skippedCount: number;
  totalInDatabase: number;
  uploadedMedicines: MedicineRow[];
  skippedNames: string[];
}

interface QuickAddMedicinesModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalCount: number;
  onUpdated: (newTotal: number) => void;
}

export function QuickAddMedicinesModal({
  isOpen,
  onClose,
  totalCount,
  onUpdated,
}: QuickAddMedicinesModalProps) {
  const [medicines, setMedicines] = useState<MedicineRow[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(false);

  // Excel analysis state
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawRowCount, setRawRowCount] = useState(0);
  const [analyzedItems, setAnalyzedItems] = useState<ParsedMedicineItem[]>([]);
  const [fileDuplicatesCount, setFileDuplicatesCount] = useState(0);

  // Single quick add
  const [singleName, setSingleName] = useState("");
  const [singleForm, setSingleForm] = useState("tablet");

  // Upload & feedback state
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enclosure, setEnclosure] = useState<UploadEnclosure | null>(null);

  // Overview search
  const [overviewQuery, setOverviewQuery] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setIsLoadingList(true);
    fetch("/api/medicines/quick-add", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.medicines)) {
          setMedicines(data.medicines);
          onUpdated(data.medicines.length);
        }
      })
      .catch(() => {})
      .finally(() => setIsLoadingList(false));
  }, [isOpen]);

  const filteredOverview = useMemo(() => {
    const q = overviewQuery.trim();
    if (!q) return medicines;
    return searchMedicines(medicines, q, 100).results.map((r) => ({
      ...r.item,
    }));
  }, [medicines, overviewQuery]);

  if (!isOpen) return null;

  const handleDownloadTemplate = () => {
    const sampleRows = [
      { Name: "Paracetamol 500mg", Form: "tablet" },
      { Name: "Azithromycin 500mg", Form: "tablet" },
      { Name: "Cetirizine 10mg", Form: "tablet" },
      { Name: "Amoxicillin 250mg", Form: "capsule" },
      { Name: "Cough Syrup 100ml", Form: "syrup" },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    ws["!cols"] = [{ wch: 28 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Medicines");
    XLSX.writeFile(wb, "kiet_medicines_template.xlsx");
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setEnclosure(null);
    setFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array" });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(firstSheet, {
        defval: "",
      });

      setRawRowCount(rows.length);

      const seen = new Set<string>();
      const parsed: ParsedMedicineItem[] = [];
      let dupCount = 0;

      for (const row of rows) {
        // Detect medicine name column flexibly
        const keys = Object.keys(row);
        const nameKey =
          keys.find((k) =>
            /^(name|medicine|medicine.?name|tablet|tablet.?name|drug|item)$/i.test(
              k.trim()
            )
          ) || keys[0];

        const formKey = keys.find((k) =>
          /^(form|default.?form|type|category)$/i.test(k.trim())
        );

        const rawName = String(row[nameKey] ?? "")
          .trim()
          .replace(/\s+/g, " ");
        if (!rawName) continue;

        const dedupKey = rawName.toLowerCase();
        if (seen.has(dedupKey)) {
          dupCount++;
          continue;
        }
        seen.add(dedupKey);

        const rawForm = formKey
          ? String(row[formKey] ?? "tablet").trim().toLowerCase()
          : "tablet";

        parsed.push({
          name: rawName,
          default_form: rawForm || "tablet",
        });
      }

      if (parsed.length === 0) {
        setError(
          "No valid medicine names found in this Excel sheet. Ensure the first column has medicine names (e.g. 'Name')."
        );
        setAnalyzedItems([]);
        setFileDuplicatesCount(0);
        return;
      }

      setAnalyzedItems(parsed);
      setFileDuplicatesCount(dupCount);
    } catch (err: any) {
      setError(err?.message || "Failed to read Excel file.");
      setAnalyzedItems([]);
    } finally {
      e.target.value = "";
    }
  };

  const handlePushAnalyzed = async () => {
    if (analyzedItems.length === 0) return;
    setIsUploading(true);
    setError(null);

    try {
      const res = await fetch("/api/medicines/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ medicines: analyzedItems }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to push medicines to database.");
      }

      setEnclosure({
        uploadedCount: data.uploadedCount || 0,
        skippedCount: data.skippedCount || 0,
        totalInDatabase: data.totalInDatabase || 0,
        uploadedMedicines: data.uploadedMedicines || [],
        skippedNames: data.skippedNames || [],
      });

      if (Array.isArray(data.medicines)) {
        setMedicines(data.medicines);
        onUpdated(data.medicines.length);
      }
      setAnalyzedItems([]);
      setFileName(null);
      setRawRowCount(0);
      setFileDuplicatesCount(0);
    } catch (err: any) {
      setError(err?.message || "Failed to upload medicines.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = singleName.trim();
    if (!clean) return;

    setIsUploading(true);
    setError(null);
    try {
      const res = await fetch("/api/medicines/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicines: [{ name: clean, default_form: singleForm }],
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to add medicine.");
      }

      setEnclosure({
        uploadedCount: data.uploadedCount || 0,
        skippedCount: data.skippedCount || 0,
        totalInDatabase: data.totalInDatabase || 0,
        uploadedMedicines: data.uploadedMedicines || [],
        skippedNames: data.skippedNames || [],
      });
      if (Array.isArray(data.medicines)) {
        setMedicines(data.medicines);
        onUpdated(data.medicines.length);
      }
      setSingleName("");
    } catch (err: any) {
      setError(err?.message || "Failed to add medicine.");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#FAF9F5] flex flex-col">
      {/* Top Bar */}
      <header className="h-16 px-6 border-b border-black/[0.08] bg-white flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 rounded-lg border border-black/10 text-[13px] font-medium text-[#1F1E1D] hover:bg-neutral-50 flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="font-serif text-[18px] font-semibold text-[#1F1E1D] leading-tight">
              Add Medicines
            </h1>
            <p className="text-[11px] text-[#666664]">
              Upload Excel inventory, analyze counts, and sync to the clinic database
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="h-8 px-3.5 rounded-lg text-[12px] font-medium flex items-center gap-1.5 border border-black/10 bg-white text-[#1F1E1D] hover:bg-neutral-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Excel Template</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-6 py-8">
        <div className="w-full max-w-[920px] mx-auto space-y-6">
          {error && (
            <div className="px-4 py-3 rounded-xl text-[13px] font-medium border bg-rose-50 border-rose-200 text-rose-800">
              {error}
            </div>
          )}

          {/* Post-Upload Enclosure */}
          {enclosure && (
            <div className="p-5 rounded-2xl bg-emerald-50/90 border border-emerald-200 space-y-3">
              <div className="flex items-center gap-2 text-emerald-900 font-semibold text-[15px]">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>
                  Upload Complete — {enclosure.uploadedCount} Medicine
                  {enclosure.uploadedCount === 1 ? "" : "s"} Pushed to Database
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-white border border-emerald-200/70">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                    Newly Uploaded
                  </div>
                  <div className="text-[22px] font-bold text-emerald-950">
                    {enclosure.uploadedCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white border border-emerald-200/70">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#666664]">
                    Already Existed (Skipped)
                  </div>
                  <div className="text-[22px] font-bold text-[#1F1E1D]">
                    {enclosure.skippedCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white border border-emerald-200/70">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#666664]">
                    Total in Database
                  </div>
                  <div className="text-[22px] font-bold text-[#1F1E1D]">
                    {enclosure.totalInDatabase}
                  </div>
                </div>
              </div>
              {enclosure.uploadedMedicines.length > 0 && (
                <div className="pt-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 mb-1.5">
                    Recently Uploaded Overview
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {enclosure.uploadedMedicines.slice(0, 40).map((m) => (
                      <span
                        key={m.id}
                        className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[12px] font-medium text-emerald-950"
                      >
                        {m.name}
                      </span>
                    ))}
                    {enclosure.uploadedMedicines.length > 40 && (
                      <span className="px-2.5 py-1 text-[12px] text-emerald-800 font-medium">
                        +{enclosure.uploadedMedicines.length - 40} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Excel Upload & Analyze Card */}
          <div className="p-6 rounded-2xl bg-white border border-black/[0.08] shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[#1F1E1D] flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Upload Medicines Excel (.xlsx, .xls, .csv)</span>
                </h2>
                <p className="text-[12px] text-[#666664] mt-0.5">
                  We will analyze the sheet first, show how many medicines are detected, and let you push them to the database.
                </p>
              </div>
              <label className="h-10 px-4 rounded-xl bg-[#1F1E1D] text-white text-[13px] font-medium hover:bg-black inline-flex items-center gap-2 cursor-pointer shrink-0">
                <UploadCloud className="w-4 h-4" />
                <span>Choose Excel File</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </label>
            </div>

            {/* Analysis Preview */}
            {analyzedItems.length > 0 && (
              <div className="p-4 rounded-xl bg-[#FAF9F5] border border-black/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-[13px] font-semibold text-[#1F1E1D]">
                      Excel Analysis: {fileName}
                    </div>
                    <div className="text-[12px] text-[#666664]">
                      Found <strong>{rawRowCount}</strong> rows &bull;{" "}
                      <strong className="text-emerald-700">
                        {analyzedItems.length} unique medicines
                      </strong>
                      {fileDuplicatesCount > 0 && (
                        <> &bull; {fileDuplicatesCount} duplicates removed</>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={handlePushAnalyzed}
                    className="h-10 px-5 rounded-xl bg-emerald-700 text-white text-[13px] font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    {isUploading
                      ? "Pushing to Database..."
                      : `Push ${analyzedItems.length} Medicines to Database`}
                  </button>
                </div>

                <div className="max-h-48 overflow-y-auto rounded-lg border border-black/10 bg-white divide-y divide-black/5">
                  {analyzedItems.slice(0, 100).map((item, idx) => (
                    <div
                      key={`${item.name}-${idx}`}
                      className="px-3.5 py-2 flex items-center justify-between text-[13px]"
                    >
                      <span className="font-medium text-[#1F1E1D]">
                        {idx + 1}. {item.name}
                      </span>
                      <span className="text-[11px] uppercase tracking-wider text-[#666664] bg-neutral-100 px-2 py-0.5 rounded">
                        {item.default_form}
                      </span>
                    </div>
                  ))}
                  {analyzedItems.length > 100 && (
                    <div className="px-3.5 py-2 text-[12px] text-[#666664] text-center">
                      Showing first 100 of {analyzedItems.length} analyzed medicines
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Quick Single Medicine Add */}
            <form
              onSubmit={handleAddSingle}
              className="pt-4 border-t border-black/[0.06] flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
            >
              <div className="flex-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
                  Quick Add Single Medicine
                </label>
                <input
                  type="text"
                  placeholder="e.g. Paracetamol 650mg"
                  value={singleName}
                  onChange={(e) => setSingleName(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-black/10 bg-[#FAF9F5]/60 text-[13px] text-[#1F1E1D] focus:outline-none focus:bg-white focus:border-black"
                />
              </div>
              <div className="w-full sm:w-36">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#666664] mb-1">
                  Form
                </label>
                <select
                  value={singleForm}
                  onChange={(e) => setSingleForm(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-black/10 bg-[#FAF9F5]/60 text-[13px] text-[#1F1E1D] focus:outline-none focus:bg-white focus:border-black"
                >
                  <option value="tablet">Tablet</option>
                  <option value="capsule">Capsule</option>
                  <option value="syrup">Syrup</option>
                  <option value="tonic">Tonic</option>
                  <option value="drops">Drops</option>
                  <option value="injection">Injection</option>
                  <option value="syringe">Syringe</option>
                  <option value="ointment">Ointment</option>
                  <option value="spray">Spray</option>
                  <option value="lotion">Lotion</option>
                  <option value="water">Water</option>
                  <option value="saline">Saline</option>
                  <option value="sachets">Sachets</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={isUploading || !singleName.trim()}
                className="h-10 px-4 rounded-xl border border-black/15 bg-white text-[13px] font-semibold text-[#1F1E1D] hover:bg-neutral-50 disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </form>
          </div>

          {/* Medicines Database Overview */}
          <div className="p-6 rounded-2xl bg-white border border-black/[0.08] shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[#1F1E1D] flex items-center gap-2">
                  <Pill className="w-4 h-4" />
                  <span>Medicines Database Overview</span>
                </h2>
                <p className="text-[12px] text-[#666664]">
                  {medicines.length || totalCount} active medicines available for instant doctor search
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#666664] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Test fast search (e.g. STU, PARA)..."
                  value={overviewQuery}
                  onChange={(e) => setOverviewQuery(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 rounded-xl border border-black/10 bg-[#FAF9F5] text-[13px] text-[#1F1E1D] focus:outline-none focus:bg-white focus:border-black"
                />
              </div>
            </div>

            {isLoadingList ? (
              <div className="py-8 text-center text-[13px] text-[#666664]">
                Loading medicines database...
              </div>
            ) : filteredOverview.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-[#666664]">
                {overviewQuery.trim()
                  ? `No medicines matching "${overviewQuery}".`
                  : "No medicines uploaded yet. Upload an Excel sheet above to get started."}
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto rounded-xl border border-black/[0.07] divide-y divide-black/[0.05]">
                {filteredOverview.map((m) => (
                  <div
                    key={m.id}
                    className="px-4 py-2.5 flex items-center justify-between text-[13px] hover:bg-neutral-50/70"
                  >
                    <span className="font-medium text-[#1F1E1D]">{m.name}</span>
                    <span className="text-[11px] uppercase tracking-wider text-[#666664] bg-neutral-100 px-2 py-0.5 rounded">
                      {m.default_form || "tablet"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
