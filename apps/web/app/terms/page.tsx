import React from "react";
import Link from "next/link";

export const metadata = {
  title: "Terms & Conditions | KIET Health Care",
  description: "Terms and Conditions for the KIET Health Care student and campus clinic platform.",
};

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#FAF9F5] text-[#1F1E1D] px-6 py-12">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-black/[0.08] p-8 sm:p-10 shadow-sm space-y-6">
        <div className="border-b border-black/[0.06] pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#666664]">
            KIET Group of Institutions &bull; Campus Health Care
          </p>
          <h1 className="font-serif text-3xl font-semibold mt-1">Terms &amp; Conditions</h1>
          <p className="text-sm text-[#666664] mt-1">Effective Date: December 2026</p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-[#333331]">
          <h2 className="text-base font-semibold text-[#1F1E1D]">1. Institutional Health Support</h2>
          <p>
            KIET Health Care is an institutional medication reminder and clinic follow-up platform
            for students of KIET Group of Institutions. The app does not diagnose conditions,
            recommend medications, or replace licensed medical advice.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#333331]">
          <h2 className="text-base font-semibold text-[#1F1E1D]">2. Medication Safety</h2>
          <p>
            Always follow the exact instructions provided by your Campus OPD Doctor. Never double up
            on a missed dose. If you experience side effects or worsening symptoms, contact the
            Campus OPD Doctor or Campus Medical Helpline immediately.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#333331]">
          <h2 className="text-base font-semibold text-[#1F1E1D]">3. Notifications &amp; Device Settings</h2>
          <p>
            Medicine reminders rely on device notification permissions. Please keep notifications
            enabled for timely reminders. For emergency medical situations, call the Campus Medical
            Helpline directly or visit the Campus Health Clinic in person.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#333331]">
          <h2 className="text-base font-semibold text-[#1F1E1D]">4. Privacy &amp; Account Deletion</h2>
          <p>
            Use of this app is governed by our{" "}
            <Link href="/privacy" className="text-[#1D4ED8] underline font-medium">
              Privacy Policy
            </Link>
            . You can request account deletion at any time in the app or on the{" "}
            <Link href="/delete-account" className="text-[#1D4ED8] underline font-medium">
              Delete Account
            </Link>{" "}
            page.
          </p>
        </section>
      </div>
    </main>
  );
}
