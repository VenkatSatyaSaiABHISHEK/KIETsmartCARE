"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, LayoutDashboard, Bell, Users, BarChart3, ChevronRight, Search } from "lucide-react";

export function OfficerMasthead() {
  const pathname = usePathname();
  const router = useRouter();
  const [officerName, setOfficerName] = useState<string>("Health Officer");
  const [openAlertCount, setOpenAlertCount] = useState<number>(0);
  const [searchVal, setSearchVal] = useState("");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    // 1. Fetch authenticated officer profile
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.authenticated && data.user) {
          setOfficerName(data.user.name || "Health Officer");
        }
      })
      .catch(() => {});

    // 2. Fetch live open alert count
    const fetchAlertCount = () => {
      fetch("/api/officer/alerts?status=open", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.counts) {
            setOpenAlertCount(data.counts.open ?? 0);
          }
        })
        .catch(() => {});
    };

    fetchAlertCount();
    const interval = setInterval(fetchAlertCount, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  const handleSignOut = () => {
    if (typeof window !== "undefined") {
      window.localStorage.clear();
      window.sessionStorage.clear();
      document.cookie = "kiet_user_role=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
      document.cookie = "kiet_session=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
      window.location.href = "/";
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && searchVal.trim()) {
      setIsMobileMenuOpen(false);
      router.push(`/officer/students?search=${encodeURIComponent(searchVal.trim())}`);
    }
  };

  const navLinks = [
    { href: "/officer", label: "Overview", icon: LayoutDashboard, count: 0 },
    { href: "/officer/alerts", label: "Alerts", icon: Bell, count: openAlertCount },
    { href: "/officer/students", label: "Students", icon: Users, count: 0 },
    { href: "/officer/reports", label: "Reports", icon: BarChart3, count: 0 },
  ];

  return (
    <>
      {/* Sticky Top Masthead */}
      <header className="sticky top-0 z-40 w-full bg-[#FAF9F5]/90 backdrop-blur-xl select-none shrink-0 border-b border-black/[0.06] shadow-[0_1px_3px_rgba(15,27,51,0.03),0_6px_16px_-4px_rgba(15,27,51,0.02)]">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-10 lg:px-[72px] h-[64px] flex items-center justify-between gap-4">
          {/* Left: Brand Icon & Navigation Links */}
          <div className="flex items-center gap-6 lg:gap-8">
            <Link
              href="/officer"
              className="flex items-center gap-2.5 hover:opacity-90 transition-opacity shrink-0 group"
              title="KIET Smart Care - Health Officer Portal"
            >
              <img
                src="/logo.png"
                alt="KIET Care Logo"
                className="h-8 w-8 rounded-lg object-contain shadow-sm border border-black/5 group-hover:scale-105 transition-transform"
              />
              <span className="hidden md:inline font-serif text-[17px] font-semibold text-[#0F1B33] tracking-tight">
                KIET Smart Care
              </span>
              <span className="inline-flex md:hidden text-[11px] font-semibold tracking-wider uppercase text-neutral-600 bg-black/[0.04] px-2 py-0.5 rounded-full border border-black/[0.04]">
                Officer
              </span>
            </Link>

            {/* Desktop Navigation with Sliding Pill Indicator */}
            <nav className="hidden sm:flex items-center gap-2 h-[64px]">
              {navLinks.map((link) => {
                const isActive =
                  link.href === "/officer"
                    ? pathname === "/officer"
                    : pathname.startsWith(link.href);

                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`relative flex items-center h-10 px-3.5 rounded-xl text-[14px] transition-colors ${
                      isActive
                        ? "text-[#0F1B33] font-semibold"
                        : "text-[#6B7280] hover:text-[#0F1B33] hover:bg-black/[0.02]"
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="activeOfficerTab"
                        transition={{ type: "spring", stiffness: 380, damping: 30 }}
                        className="absolute inset-0 bg-white rounded-xl shadow-[0_2px_8px_rgba(15,27,51,0.06),0_1px_2px_rgba(15,27,51,0.04)] border border-black/[0.06] -z-10"
                      />
                    )}
                    <span className="relative z-10">{link.label}</span>
                    {link.count > 0 && (
                      <span className="relative ml-2 flex items-center z-10">
                        <span className="absolute -inset-0.5 rounded-full bg-rose-500 opacity-75 animate-ping" />
                        <span className="relative px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold tabular-nums shadow-sm">
                          {link.count}
                        </span>
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right: Search, Officer Name & Outlined Sign out */}
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="relative hidden md:block w-64">
              <input
                type="text"
                placeholder="Search roll number or name..."
                value={searchVal}
                onChange={(e) => setSearchVal(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                className="w-full h-8 pl-3 pr-3 text-[13px] bg-white border border-black/10 rounded-xl text-[#0F1B33] placeholder-[#9CA3AF] shadow-sm focus:outline-none focus:ring-1 focus:ring-black/30 transition-all"
              />
            </div>

            <span className="hidden lg:inline text-[13px] font-medium text-[#0F1B33] whitespace-nowrap">
              {officerName}
            </span>

            <button
              type="button"
              onClick={handleSignOut}
              className="hidden sm:inline-flex h-8 px-3.5 items-center text-[12px] font-sans font-medium text-[#0F1B33] bg-white border border-black/10 rounded-xl shadow-sm hover:bg-neutral-50 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
            >
              Sign out
            </button>

            {/* Mobile Hamburger Button */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="sm:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 bg-white shadow-sm text-neutral-800 hover:bg-neutral-50 active:scale-95 transition-all"
            >
              {isMobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Drawer with Spring Entrance */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="sm:hidden w-full border-t border-black/[0.06] bg-[#FAF9F5] px-4 py-3 shadow-xl flex flex-col gap-2 overflow-hidden"
            >
              {/* Mobile Quick Search */}
              <div className="relative w-full mb-1">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-neutral-400" />
                <input
                  type="text"
                  placeholder="Search roll number or student name..."
                  value={searchVal}
                  onChange={(e) => setSearchVal(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  className="w-full h-8 pl-8 pr-3 text-[12px] bg-white border border-black/10 rounded-xl text-neutral-800 placeholder-neutral-400 shadow-sm focus:outline-none focus:ring-1 focus:ring-black"
                />
              </div>

              {/* Officer Profile & Sign out */}
              <div className="flex items-center justify-between pb-2 border-b border-black/[0.06]">
                <div className="text-[12px] font-semibold text-neutral-900">
                  {officerName}
                  <span className="block text-[10px] font-normal text-neutral-500">Surveillance Officer</span>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="text-[11px] font-medium text-rose-600 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg transition-colors"
                >
                  Sign out
                </button>
              </div>

              {/* Navigation items */}
              {navLinks.map((link) => {
                const Icon = link.icon;
                const isActive =
                  link.href === "/officer"
                    ? pathname === "/officer"
                    : pathname.startsWith(link.href);

                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] transition-all ${
                      isActive
                        ? "bg-white font-semibold text-neutral-900 shadow-sm border border-black/[0.06]"
                        : "text-neutral-700 hover:bg-white/60"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 ${isActive ? "text-[#0F1B33]" : "text-neutral-400"}`} />
                      <span>{link.label}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {link.count > 0 && (
                        <span className="relative flex items-center">
                          <span className="absolute -inset-0.5 rounded-full bg-rose-500 opacity-75 animate-ping" />
                          <span className="relative px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold tabular-nums">
                            {link.count}
                          </span>
                        </span>
                      )}
                      <ChevronRight className="h-4 w-4 text-neutral-300" />
                    </div>
                  </Link>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF9F5]/95 backdrop-blur-md border-t border-black/[0.06] flex items-center justify-around h-[56px] select-none shadow-[0_-2px_12px_rgba(0,0,0,0.04)]">
        {navLinks.map((link) => {
          const isActive =
            link.href === "/officer"
              ? pathname === "/officer"
              : pathname.startsWith(link.href);

          return (
            <Link
              key={link.href}
              href={link.href}
              className={`flex-1 flex flex-col items-center justify-center h-full text-[12px] font-sans relative transition-colors ${
                isActive
                  ? "text-[#0F1B33] font-semibold"
                  : "text-[#6B7280] hover:text-[#0F1B33]"
              }`}
            >
              <div className="flex items-center gap-1">
                <span>{link.label}</span>
                {link.count > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold tabular-nums shadow-sm">
                    {link.count}
                  </span>
                )}
              </div>
              {isActive && (
                <div className="absolute bottom-1 w-6 h-[2.5px] rounded-full bg-[#0F1B33]" />
              )}
            </Link>
          );
        })}
      </div>
    </>
  );
}
