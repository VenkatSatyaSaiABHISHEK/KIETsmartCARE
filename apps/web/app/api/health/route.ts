import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

interface CheckResult {
  ok: boolean;
  latency_ms?: number;
  count?: number;
  error?: string;
}

export async function GET() {
  const startedAt = Date.now();
  const checks: Record<string, CheckResult> = {};

  const hasUrl = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const hasServiceKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  checks.env = {
    ok: hasUrl && hasServiceKey,
    error: !hasUrl
      ? "Missing NEXT_PUBLIC_SUPABASE_URL"
      : !hasServiceKey
      ? "Missing SUPABASE_SERVICE_ROLE_KEY"
      : undefined,
  };

  if (!checks.env.ok) {
    return NextResponse.json(
      {
        status: "degraded",
        service: "KIET Healthcare API Bodyguard",
        institution: "KIET Group of Institutions, Korangi, India",
        timestamp: new Date().toISOString(),
        latency_ms: Date.now() - startedAt,
        checks,
      },
      { status: 503 }
    );
  }

  try {
    const supabase = createAdminClient();
    const coreTables = ["students", "medicines", "visits", "dose_schedule", "dose_events"] as const;

    await Promise.all(
      coreTables.map(async (table) => {
        const t0 = Date.now();
        const { count, error } = await supabase
          .from(table)
          .select("id", { count: "exact", head: true });
        checks[`db_${table}`] = error
          ? { ok: false, latency_ms: Date.now() - t0, error: error.message }
          : { ok: true, latency_ms: Date.now() - t0, count: count ?? 0 };
      })
    );

    // Non-blocking schema check for optional gender/email columns on students
    const colStart = Date.now();
    const { error: colErr } = await supabase
      .from("students")
      .select("gender, email")
      .limit(1);
    checks.schema_student_extras = colErr
      ? { ok: false, latency_ms: Date.now() - colStart, error: colErr.message }
      : { ok: true, latency_ms: Date.now() - colStart };
  } catch (err: any) {
    checks.supabase_client = {
      ok: false,
      error: err?.message || "Failed to initialize Supabase client",
    };
  }

  const coreOk = Object.entries(checks)
    .filter(([k]) => k !== "schema_student_extras")
    .every(([, v]) => v.ok);

  return NextResponse.json(
    {
      status: coreOk ? "healthy" : "degraded",
      service: "KIET Healthcare API Bodyguard",
      institution: "KIET Group of Institutions, Korangi, India",
      timestamp: new Date().toISOString(),
      latency_ms: Date.now() - startedAt,
      checks,
    },
    { status: coreOk ? 200 : 503 }
  );
}
