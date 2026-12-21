"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { UserPlus, Pill } from "lucide-react";
import { RoleSelector } from "@/components/auth/RoleSelector";
import { PinInput } from "@/components/auth/PinInput";
import { QuickAddStudentsModal } from "@/components/auth/QuickAddStudentsModal";
import { QuickAddMedicinesModal } from "@/components/auth/QuickAddMedicinesModal";
import { UserRole } from "@/lib/auth/pin-service";

export default function PinLoginPage() {
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isError, setIsError] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [isDoctorPeeking, setIsDoctorPeeking] = useState(false);
  const [isAddStudentsOpen, setIsAddStudentsOpen] = useState(false);
  const [isAddMedicinesOpen, setIsAddMedicinesOpen] = useState(false);
  const [medicinesTotalCount, setMedicinesTotalCount] = useState(0);
  const [studentStats, setStudentStats] = useState<{
    total: number;
    hostlers: number;
    dayScholars: number;
    males: number;
    females: number;
  }>({ total: 0, hostlers: 0, dayScholars: 0, males: 0, females: 0 });

  useEffect(() => {
    fetch("/api/students/quick-add", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.total === "number") {
          setStudentStats({
            total: data.total,
            hostlers: data.hostlers || 0,
            dayScholars: data.dayScholars || 0,
            males: data.males || 0,
            females: data.females || 0,
          });
        }
      })
      .catch(() => {});

    fetch("/api/medicines/quick-add", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.total === "number") {
          setMedicinesTotalCount(data.total);
        }
      })
      .catch(() => {});
  }, []);

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setIsError(false);
    setIsSuccess(false);
    setErrorMessage(null);
  };

  const handleBackToRoles = () => {
    setSelectedRole(null);
    setIsError(false);
    setIsSuccess(false);
    setErrorMessage(null);
  };

  const handlePinSubmit = async (pin: string) => {
    if (!selectedRole || isLoading || isSuccess) return;

    setIsLoading(true);
    setIsError(false);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/auth/pin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: selectedRole, pin }),
      });

      const data = await res.json();

      if (data.success) {
        setIsSuccess(true);
        setIsLoading(false);
        setTimeout(() => {
          window.location.href = data.redirectUrl || `/${selectedRole}`;
        }, 500);
      } else {
        setIsError(true);
        setIsLoading(false);
        setErrorMessage(data.error || "Incorrect PIN entered.");
        if (data.remainingAttempts !== undefined) {
          setRemainingAttempts(data.remainingAttempts);
        }
      }
    } catch (err: any) {
      setIsError(true);
      setIsLoading(false);
      setErrorMessage(err?.message || "Connection failed. Please check network.");
    }
  };

  return (
    <div className="relative min-h-screen w-full flex flex-col justify-center items-center bg-[#FAF9F5] px-6 py-12 overflow-x-hidden selection:bg-[#E8E6DF]">
      {/* Top-Left: KIET Group of Institutions Logo */}
      <div className="fixed top-4 left-5 z-30 select-none pointer-events-none">
        <img
          src="/kiet-logo-clean.png"
          alt="KIET Group of Institutions"
          className="h-11 sm:h-14 w-auto object-contain"
        />
      </div>

      {/* Top-Right: KIET Smart City Lab Logo */}
      <div className="fixed top-3.5 right-5 z-30 select-none pointer-events-none">
        <img
          src="/smart-city-logo.png"
          alt="KIET Smart City Lab"
          className="h-14 sm:h-16 w-auto object-contain"
        />
      </div>

      {/* Doctor peeking animation from the top border */}
      <div
        className="fixed top-0 left-1/2 -translate-x-[calc(50%+18px)] z-40 cursor-pointer select-none group"
        onClick={() => setIsDoctorPeeking((prev) => !prev)}
        title="Campus Doctor"
      >
        <div
          className="w-[560px] h-[560px] overflow-hidden flex items-center justify-center transition-all duration-500 ease-out group-hover:translate-y-4"
          style={{
            transform: `rotate(180deg) ${isDoctorPeeking ? "translateY(-18px)" : "translateY(0px)"}`,
            marginTop: "-310px",
            filter: "drop-shadow(0 6px 12px rgba(0,0,0,0.06))",
          }}
        >
          <iframe
            src="https://lottie.host/embed/e04eb132-ffdf-4d3a-af62-9c3fa0d475a8/aJztvBSfdA.json"
            className="w-full h-full border-0 pointer-events-none"
            style={{ background: "transparent" }}
            title="Campus Doctor Animation"
          />
        </div>
      </div>

      {/* Centered Single Column (max-w 460px) */}
      <div className="w-full max-w-[460px] flex flex-col items-center">
        <AnimatePresence mode="wait">
          {!selectedRole ? (
            <motion.div
              key="roles"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="w-full flex flex-col items-center"
            >
              <p className="mb-5 text-[15px] text-[#666664] font-normal tracking-tight text-center">
                Select your role
              </p>

              <RoleSelector onSelectRole={handleSelectRole} />

              {/* Two Boxes: Add Students & Add Medicines */}
              <div className="mt-3 grid grid-cols-2 gap-3 w-full">
                <button
                  type="button"
                  onClick={() => setIsAddStudentsOpen(true)}
                  className="group relative flex h-[74px] items-center gap-3 rounded-2xl border border-black/10 bg-white px-4 transition-all duration-200 ease-out shadow-[0_2px_8px_rgba(0,0,0,0.04),0_8px_20px_rgba(0,0,0,0.04)] hover:shadow-[0_12px_32px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.06)] hover:border-black/30 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black text-left cursor-pointer"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/[0.04] text-black group-hover:bg-black group-hover:text-white transition-all duration-200 shadow-sm">
                    <UserPlus className="h-4 w-4" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[14px] font-semibold leading-tight text-black tracking-tight truncate">
                      Add Students
                    </span>
                    <span className="mt-1 text-[11px] leading-tight text-black/50 group-hover:text-black/70 transition-colors truncate">
                      {studentStats.total > 0 ? `${studentStats.total} in DB` : "Upload Excel"}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setIsAddMedicinesOpen(true)}
                  className="group relative flex h-[74px] items-center gap-3 rounded-2xl border border-black/10 bg-white px-4 transition-all duration-200 ease-out shadow-[0_2px_8px_rgba(0,0,0,0.04),0_8px_20px_rgba(0,0,0,0.04)] hover:shadow-[0_12px_32px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.06)] hover:border-black/30 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black text-left cursor-pointer"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/[0.04] text-black group-hover:bg-black group-hover:text-white transition-all duration-200 shadow-sm">
                    <Pill className="h-4 w-4" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-[14px] font-semibold leading-tight text-black tracking-tight truncate">
                      Add Medicines
                    </span>
                    <span className="mt-1 text-[11px] leading-tight text-black/50 group-hover:text-black/70 transition-colors truncate">
                      {medicinesTotalCount > 0 ? `${medicinesTotalCount} in DB` : "Upload Excel"}
                    </span>
                  </div>
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="pin"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15, ease: "easeOut" }}
              className="w-full"
            >
              <PinInput
                role={selectedRole}
                length={selectedRole === "admin" ? 8 : 5}
                onComplete={handlePinSubmit}
                onBack={handleBackToRoles}
                isLoading={isLoading}
                isError={isError}
                isSuccess={isSuccess}
                errorMessage={errorMessage}
                remainingAttempts={remainingAttempts}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Quick Add Students Modal */}
      <QuickAddStudentsModal
        isOpen={isAddStudentsOpen}
        onClose={() => setIsAddStudentsOpen(false)}
        stats={studentStats}
        onAdded={(stats) => setStudentStats(stats)}
      />

      {/* Quick Add Medicines Modal */}
      <QuickAddMedicinesModal
        isOpen={isAddMedicinesOpen}
        onClose={() => setIsAddMedicinesOpen(false)}
        totalCount={medicinesTotalCount}
        onUpdated={(newTotal) => setMedicinesTotalCount(newTotal)}
      />

      {/* Fixed bottom-center footer */}
      <footer className="fixed bottom-6 left-0 right-0 text-center select-none pointer-events-none">
        <p className="text-[12px] text-[var(--text-muted)]">
          KIET Group of Institutions
        </p>
      </footer>
    </div>
  );
}
