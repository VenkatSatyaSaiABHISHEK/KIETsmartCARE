"use client";

import React, { useState } from "react";
import Link from "next/link";

export default function DeleteAccountPage() {
  const [rollNumber, setRollNumber] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rollNumber.trim() || !confirmed) return;

    setIsSubmitting(true);
    setResult(null);
    try {
      const res = await fetch("/api/student/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roll_number: rollNumber.trim().toUpperCase() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not delete account.");
      }
      setResult({
        type: "success",
        text: data.message || "Your account and personal profile data have been deleted.",
      });
      setRollNumber("");
      setConfirmed(false);
    } catch (err: any) {
      setResult({
        type: "error",
        text: err?.message || "Failed to process deletion request.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#FAF9F5] text-[#1F1E1D] px-6 py-12 flex items-center justify-center">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-black/[0.08] p-8 shadow-sm space-y-6">
        <div className="border-b border-black/[0.06] pb-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#666664]">
            KIET Health Care &bull; Account Deletion
          </p>
          <h1 className="font-serif text-2xl font-semibold mt-1">Delete Student Account</h1>
          <p className="text-sm text-[#666664] mt-1">
            Permanently remove your student app login, meal schedule, and personal contact details.
          </p>
        </div>

        {result && (
          <div
            className={`px-4 py-3 rounded-xl text-sm font-medium border ${
              result.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {result.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#666664] mb-1.5">
              Student Roll Number
            </label>
            <input
              type="text"
              required
              placeholder="e.g. 23B21A4501"
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-black/15 bg-[#FAF9F5] text-sm font-mono uppercase focus:outline-none focus:bg-white focus:border-black"
            />
          </div>

          <label className="flex items-start gap-2.5 text-sm text-[#333331] cursor-pointer">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-1"
            />
            <span>
              I understand that deleting my account will remove my app access, meal preferences,
              and scheduled medicine reminders.
            </span>
          </label>

          <button
            type="submit"
            disabled={isSubmitting || !rollNumber.trim() || !confirmed}
            className="w-full h-11 rounded-xl bg-rose-700 text-white text-sm font-semibold hover:bg-rose-800 disabled:opacity-40 cursor-pointer transition-colors"
          >
            {isSubmitting ? "Deleting Account..." : "Permanently Delete Account"}
          </button>
        </form>

        <div className="pt-2 border-t border-black/[0.06] flex items-center justify-between text-xs text-[#666664]">
          <Link href="/privacy" className="hover:underline">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:underline">
            Terms &amp; Conditions
          </Link>
        </div>
      </div>
    </main>
  );
}
