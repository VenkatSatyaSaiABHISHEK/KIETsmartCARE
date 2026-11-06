"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RoleSelector } from "@/components/auth/RoleSelector";
import { PinInput } from "@/components/auth/PinInput";
import { UserRole } from "@/lib/auth/pin-service";

export default function PinLoginPage() {
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isError, setIsError] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [isCatPeeking, setIsCatPeeking] = useState(false);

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
      {/* Campus Cat peeking animation from the top border */}
      <div
        className="fixed top-0 left-1/2 -translate-x-1/2 z-40 cursor-pointer select-none group"
        onClick={() => setIsCatPeeking((prev) => !prev)}
        title="Campus Cat"
      >
        <div
          className="w-[190px] h-[130px] overflow-hidden flex items-center justify-center transition-all duration-500 ease-out group-hover:translate-y-3"
          style={{
            transform: `rotate(180deg) ${isCatPeeking ? "translateY(-14px)" : "translateY(0px)"}`,
            marginTop: "-22px",
            filter: "drop-shadow(0 6px 12px rgba(0,0,0,0.06))",
          }}
        >
          <iframe
            src="https://lottie.host/embed/9e506062-5f1a-4fe1-a03a-df1822b1b1b9/taZABzSbck.lottie"
            className="w-full h-full border-0 pointer-events-none"
            style={{ background: "transparent" }}
            title="Campus Cat Animation"
          />
        </div>
      </div>

      {/* Centered Single Column (max-w 460px) in Claude Minimalist Aesthetic */}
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
              {/* Claude Style Warm Header with Editorial Calligraphy Animation */}
              <div className="text-center mb-9">
                <motion.h1
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                  className="text-[38px] sm:text-[46px] font-normal leading-tight text-[#1F1E1D] font-serif tracking-[-0.025em]"
                >
                  <motion.span
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
                  >
                    Who are{" "}
                  </motion.span>
                  <motion.span
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="relative inline-block font-normal"
                  >
                    <span className="italic font-serif">you?</span>
                    <svg
                      viewBox="0 0 92 18"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      className="absolute -bottom-1 left-0 w-full h-[14px] pointer-events-none overflow-visible"
                    >
                      {/* Continuous looping hand-drawn ink stroke under "you?" */}
                      <motion.path
                        d="M 2,10 C 24,12 52,11 72,8"
                        stroke="#D97757"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        animate={{
                          pathLength: [0, 1, 1, 1, 0],
                          opacity: [0, 1, 1, 1, 0],
                        }}
                        transition={{
                          duration: 4.6,
                          repeat: Infinity,
                          ease: [0.16, 1, 0.3, 1],
                          times: [0, 0.22, 0.78, 0.92, 1],
                        }}
                      />
                      {/* Continuous looping delicate little cross (+) drawing under 'u' */}
                      <motion.path
                        d="M 77,4 L 85,12 M 85,4 L 77,12"
                        stroke="#D97757"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        animate={{
                          pathLength: [0, 0, 1, 1, 1, 0],
                          opacity: [0, 0, 1, 1, 1, 0],
                          scale: [0.7, 0.7, 1.15, 1, 1, 0.7],
                        }}
                        transition={{
                          duration: 4.6,
                          repeat: Infinity,
                          ease: [0.16, 1, 0.3, 1],
                          times: [0, 0.16, 0.28, 0.78, 0.92, 1],
                        }}
                      />
                    </svg>
                  </motion.span>
                </motion.h1>
                <motion.p
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.65, ease: "easeOut" }}
                  className="mt-3 text-[15px] text-[#666664] font-normal tracking-tight"
                >
                  Select your role to continue.
                </motion.p>
              </div>

              <RoleSelector onSelectRole={handleSelectRole} />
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

      {/* Fixed bottom-center footer */}
      <footer className="fixed bottom-6 left-0 right-0 text-center select-none pointer-events-none">
        <p className="text-[12px] text-[var(--text-muted)]">
          KIET Group of Institutions
        </p>
      </footer>
    </div>
  );
}
