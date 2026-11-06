"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Phone, CheckCircle2, AlertTriangle, PhoneOff, X } from "lucide-react";

interface OfficerCallDrawerProps {
  alert?: {
    id: string;
    student_name: string;
    roll_number: string;
    branch: string;
    phone: string;
    reason: string;
  } | null;
  alertId?: string;
  studentName?: string;
  rollNumber?: string;
  branch?: string;
  phone?: string;
  reason?: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function OfficerCallDrawer({
  alert,
  alertId,
  studentName,
  rollNumber,
  branch,
  phone,
  reason,
  isOpen,
  onClose,
  onSuccess,
}: OfficerCallDrawerProps) {
  const [outcome, setOutcome] = useState<string>("Reached and fine");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const id = alert?.id || alertId;
  const sName = alert?.student_name || studentName || "Student";
  const sRoll = alert?.roll_number || rollNumber || "";
  const sBranch = alert?.branch || branch || "";
  const sPhone = alert?.phone || phone || "";
  const sReason = alert?.reason || reason || "Alert Flagged";

  if (!id) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/officer/call-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          alertId: id,
          outcome,
          notes,
          resolveAlert: outcome === "Reached and fine",
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to submit call log");
      }

      setNotes("");
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to submit call log.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const outcomeOptions = [
    {
      id: "Reached and fine",
      label: "Reached and fine",
      desc: "Student verified stable; resolves active alert.",
      icon: CheckCircle2,
      accent: "text-emerald-600",
    },
    {
      id: "Reached and advised a visit",
      label: "Reached and advised a visit",
      desc: "Advised in-person evaluation at OPD Clinic.",
      icon: AlertTriangle,
      accent: "text-amber-600",
    },
    {
      id: "Not reached",
      label: "Not reached",
      desc: "Unanswered or switched off; will retry outreach.",
      icon: PhoneOff,
      accent: "text-neutral-500",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* 460px Slide-out Panel with Spring Physics */}
      <motion.div
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", damping: 32, stiffness: 350 }}
        className="relative w-full max-w-[460px] bg-white h-full shadow-[0_24px_64px_-12px_rgba(15,27,51,0.25)] flex flex-col z-10 border-l border-black/[0.08]"
      >
        {/* Header */}
        <div className="h-[68px] px-6 border-b border-black/[0.06] flex items-center justify-between shrink-0 bg-[#FAF9F5]/70">
          <div>
            <h3 className="font-serif text-[19px] font-semibold text-[#0F1B33]">
              Log Outreach Call
            </h3>
            <p className="text-[12px] text-[#6B7280]">
              {sName} {sRoll ? `(${sRoll})` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl border border-black/10 text-neutral-500 hover:text-black hover:bg-neutral-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3.5 text-[12px] text-rose-800 bg-rose-50 border border-rose-200 rounded-xl">
              {errorMsg}
            </div>
          )}

          {/* Student Dossier Pill */}
          <div className="p-4 rounded-2xl bg-neutral-50 border border-black/[0.06] flex items-center justify-between">
            <div>
              <div className="font-serif font-semibold text-[16px] text-[#0F1B33]">
                {sName}
              </div>
              <div className="text-[12px] text-[#6B7280] font-mono mt-0.5">
                {sRoll} {sBranch ? `· ${sBranch}` : ""}
              </div>
              <div className="text-[11px] font-medium text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md inline-block mt-1.5 border border-rose-200/60">
                Reason: {sReason}
              </div>
            </div>

            {sPhone && (
              <a
                href={`tel:${sPhone}`}
                className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-medium text-[12px] flex items-center gap-1.5 transition-all shadow-sm"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call {sPhone}</span>
              </a>
            )}
          </div>

          {/* Outcome Radio Options */}
          <div>
            <label className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280] block mb-2.5">
              OUTREACH OUTCOME
            </label>
            <div className="space-y-2">
              {outcomeOptions.map((opt) => {
                const Icon = opt.icon;
                const isSelected = outcome === opt.id;
                return (
                  <div
                    key={opt.id}
                    onClick={() => setOutcome(opt.id)}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                      isSelected
                        ? "bg-neutral-100/90 border-black/40 shadow-xs ring-1 ring-black/10"
                        : "bg-white border-black/10 hover:bg-neutral-50"
                    }`}
                  >
                    <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${opt.accent}`} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#0F1B33]">
                        {opt.label}
                      </div>
                      <div className="text-[12px] text-[#6B7280] mt-0.5 leading-snug">
                        {opt.desc}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Notes Input */}
          <div>
            <label className="text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-[#6B7280] block mb-2">
              ACTION NOTES / CLINICAL OBSERVATION
            </label>
            <textarea
              rows={3}
              placeholder="e.g., Student confirmed they took Paracetamol 30 mins late after breakfast. Feels fine now."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-3 text-[13px] font-sans border border-black/10 rounded-xl bg-neutral-50/50 text-[#0F1B33] placeholder-neutral-400 focus:outline-none focus:ring-1 focus:ring-black resize-none"
            />
          </div>

          {/* Submit Action */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-11 rounded-xl bg-[#0F1B33] hover:bg-[#1A2D54] active:scale-[0.98] text-white text-[13px] font-semibold transition-all shadow-sm disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <span>Saving outreach record...</span>
              ) : (
                <span>Save Outreach Log &amp; Update Record</span>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
