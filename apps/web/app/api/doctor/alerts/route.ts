import { NextRequest, NextResponse } from "next/server";
import { PinAuthService } from "@/lib/auth/pin-service";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sessionToken = req.cookies.get("kiet_session")?.value;
    if (!sessionToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = PinAuthService.verifySessionToken(sessionToken);
    if (!payload || payload.role !== "doctor") {
      return NextResponse.json({ error: "Doctor role required" }, { status: 403 });
    }

    const supabase = createAdminClient();

    let candidateDoctorIds = [payload.id];
    const { data: directProfile } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", payload.id)
      .maybeSingle();

    if (directProfile) {
      candidateDoctorIds = [directProfile.id];
    } else {
      const { data: matchedDoc } = await supabase
        .from("profiles")
        .select("id")
        .eq("role", "doctor")
        .limit(1)
        .maybeSingle();
      if (matchedDoc) {
        candidateDoctorIds = [payload.id, matchedDoc.id];
      }
    }

    // Auto-resolve stale alerts that have been waiting 1 or more days (>= 24 hours)
    const oneDayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await supabase
      .from("alerts")
      .update({
        status: "resolved",
        resolved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .in("doctor_id", candidateDoctorIds)
      .in("status", ["open", "in_progress"])
      .lt("created_at", oneDayAgoIso);

    let alerts: any[] | null = null;
    const { data: primaryAlerts, error: primaryError } = await supabase
      .from("alerts")
      .select(`
        id,
        created_at,
        severity,
        type,
        status,
        students ( id, name, roll_number, phone ),
        visits (
          id,
          problem_category,
          visit_medications (
            label,
            medicines ( name )
          )
        )
      `)
      .in("doctor_id", candidateDoctorIds)
      .in("status", ["open", "in_progress"])
      .order("created_at", { ascending: false });

    if (primaryError) {
      console.warn("Primary doctor alerts query failed, using safe fallback:", primaryError.message);
      const { data: fallbackAlerts, error: fallbackError } = await supabase
        .from("alerts")
        .select(`
          id,
          created_at,
          severity,
          type,
          status,
          students ( id, name, roll_number, phone ),
          visits ( id, problem_category )
        `)
        .in("doctor_id", candidateDoctorIds)
        .in("status", ["open", "in_progress"])
        .order("created_at", { ascending: false });

      if (fallbackError) {
        return NextResponse.json({ error: fallbackError.message }, { status: 500 });
      }
      alerts = fallbackAlerts;
    } else {
      alerts = primaryAlerts;
    }

    const doctorAlerts = (alerts || []).map((a: any) => {
      const s = Array.isArray(a.students) ? a.students[0] : a.students;
      const v = Array.isArray(a.visits) ? a.visits[0] : a.visits;
      const meds = (v?.visit_medications || []).map((vm: any) => {
        const m = Array.isArray(vm.medicines) ? vm.medicines[0] : vm.medicines;
        return m?.name || vm.label || "Medication";
      });

      let reasonText = "Alert Flagged";
      if (a.type === "worse") reasonText = "Reported worse";
      else if (a.type === "same") reasonText = "Reported no improvement";
      else if (a.type === "side_effect") reasonText = "Side effect reported";
      else if (a.type === "no_response") reasonText = "No response";

      return {
        id: a.id,
        student_id: s?.id,
        student_name: s?.name || "Student",
        roll_number: s?.roll_number || "—",
        phone: s?.phone || "+91 98765 43210",
        problem_category: v?.problem_category || "Condition",
        reason: reasonText,
        reported_at: a.created_at,
        severity: a.severity,
        status: a.status,
        medicines: meds,
      };
    });

    const uniqueStudents = new Set(
      doctorAlerts.map((a: any) => a.student_id || a.roll_number || a.id)
    );

    return NextResponse.json({
      alerts: doctorAlerts,
      grouped_count: uniqueStudents.size,
    });
  } catch (err: any) {
    console.error("GET /api/doctor/alerts error:", err);
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const sessionToken = req.cookies.get("kiet_session")?.value;
    if (!sessionToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = PinAuthService.verifySessionToken(sessionToken);
    if (!payload || payload.role !== "doctor") {
      return NextResponse.json({ error: "Doctor role required" }, { status: 403 });
    }

    const body = await req.json();
    const alertIds: string[] = Array.isArray(body.alertIds)
      ? body.alertIds
      : body.alertId
      ? [body.alertId]
      : [];

    if (alertIds.length === 0) {
      return NextResponse.json({ error: "No alert IDs provided" }, { status: 400 });
    }

    const supabase = createAdminClient();
    const nowIso = new Date().toISOString();

    const { error } = await supabase
      .from("alerts")
      .update({
        status: "resolved",
        resolved_at: nowIso,
        updated_at: nowIso,
      })
      .in("id", alertIds);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, resolvedCount: alertIds.length });
  } catch (err: any) {
    console.error("POST /api/doctor/alerts error:", err);
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}

