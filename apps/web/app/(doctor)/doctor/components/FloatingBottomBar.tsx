"use client";

import React from "react";

interface FloatingBottomBarProps {
  summaryText: string;
  warningText?: string | null;
  isReady: boolean;
  onReview: () => void;
}

export function FloatingBottomBar({
  summaryText,
  warningText,
  isReady,
  onReview,
}: FloatingBottomBarProps) {
  return (
    <div className="fixed bottom-6 left-0 right-0 z-30 flex justify-center px-4 pointer-events-none">
      <div className="w-full max-w-[760px] h-[64px] bg-white/95 backdrop-blur-xl rounded-2xl shadow-[0_20px_48px_-10px_rgba(15,27,51,0.16),0_4px_16px_rgba(15,27,51,0.06)] border border-black/[0.08] flex items-center justify-between px-6 pointer-events-auto transition-all">
        {/* Left: Summary Built from Choices or Validation Message */}
        <div className="flex items-center gap-3 min-w-0 pr-4">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              warningText ? "bg-rose-500" : "bg-emerald-500"
            }`}
          />
          <div
            className={`text-[14px] font-sans font-medium truncate ${
              warningText ? "text-[#B91C1C]" : "text-[#0F1B33]"
            }`}
          >
            {warningText || summaryText || "Select clinical problem & medication schedule"}
          </div>
        </div>

        {/* Right: Solid Review Button with Shortcut Hint */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onReview}
            className={`h-10 px-6 rounded-xl text-white text-[13px] font-semibold active:scale-95 transition-all cursor-pointer shadow-sm flex items-center gap-2 ${
              isReady
                ? "bg-[#0F1B33] hover:bg-[#1A2D54]"
                : "bg-[#0F1B33]/60 hover:bg-[#0F1B33]/80"
            }`}
          >
            <span>Review &amp; Prescribe</span>
            <span className="hidden sm:inline-block text-[10px] font-mono bg-white/20 px-1.5 py-0.5 rounded text-white/90">
              Ctrl+↵
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

