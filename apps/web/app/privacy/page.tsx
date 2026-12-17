import React from "react";
import Link from "next/link";

export const metadata = {
  title: "Privacy Policy | KIET Health Care",
  description: "Privacy Policy for the KIET Health Care student and campus clinic platform.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#FAF9F5] text-[#1F1E1D] px-6 py-12">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-black/[0.08] p-8 sm:p-10 shadow-sm space-y-6">
        <div className="border-b border-black/[0.06] pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#666664]">
            KIET Group of Institutions &bull; Campus Health Care
          </p>
          <h1 className="font-serif text-3xl font-semibold mt-1">Privacy Policy</h1>
          <p className="text-sm text-[#666664] mt-1">Effective Date: December 2026</p>
        </div>

        <section className="space-y-2 text-sm leading-relaxed text-[#333331]">
          <h2 className="text-base font-semibold text-[#1F1E1D]">1. Information We Collect</h2>
          <p>
            KIET Health Care (&ldquo;KIET Smart Care&rdquo;) collects only the information necessary
            to deliver campus clinic prescriptions and medicine reminders to enrolled students:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Student identification details: Full name, institutional roll number, branch, year, and residence type.</li>
            <li>Personal preferences: Daily meal timings (breakfast, lunch, dinner) used solely to schedule local dose reminder notifications.</li>
            <li>Clinical &amp; adherence records: Prescriptions entered by the Campus OPD Doctor, dose confirmation responses (Taken, Taken Late, Not Taken), and post-course recovery feedback.</li>
            <li>Device notification token (if granted) to deliver prescription updates.</li>
          </ul>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#333331]">
          <h2 className="text-base font-semibold text-[#1F1E1D]">2. How We Use Information</h2>
          <p>
            Your information is used strictly for campus healthcare delivery, scheduling medicine
            reminders on your device, and alerting the Campus OPD Doctor or Health Officer if you
            report worsening symptoms or side effects. We never sell, rent, or share your data with
            third-party advertisers or marketing networks.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#333331]">
          <h2 className="text-base font-semibold text-[#1F1E1D]">3. Data Security &amp; Access Control</h2>
          <p>
            All data is encrypted in transit (HTTPS/TLS) and protected by database Row Level Security
            (RLS). Students can view only their own records. Administrative staff cannot access
            clinical notes or prescriptions.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#333331]">
          <h2 className="text-base font-semibold text-[#1F1E1D]">4. Account &amp; Data Deletion</h2>
          <p>
            Students may delete their account at any time directly inside the KIET Health Care mobile
            app under <strong>Profile &rarr; Delete Account</strong>, or online via our{" "}
            <Link href="/delete-account" className="text-[#1D4ED8] underline font-medium">
              Account Deletion Request Page
            </Link>
            .
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-[#333331]">
          <h2 className="text-base font-semibold text-[#1F1E1D]">5. Contact</h2>
          <p>
            For privacy questions, contact the Campus Health Clinic at KIET Group of Institutions or
            visit the OPD Helpdesk.
          </p>
        </section>
      </div>
    </main>
  );
}
