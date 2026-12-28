import { NextRequest, NextResponse } from "next/server";
import { PinAuthService } from "@/lib/auth/pin-service";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRepeatVisitAlerts } from "@/lib/doctor/repeat-visits";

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

    const { alerts, repeatedTodayCount } = await getRepeatVisitAlerts(supabase, candidateDoctorIds);

    return NextResponse.json({
      alerts,
      grouped_count: alerts.length,
      repeated_today_count: repeatedTodayCount,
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

    const { error } = await supabase.from("audit_logs").insert(
      alertIds.map((id) => ({
        user_id: payload.id,
        action: "REPEAT_ALERT_REVIEWED",
        table_name: "visits",
        record_id: id,
        metadata: { reviewed_at: new Date().toISOString() },
      }))
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, resolvedCount: alertIds.length });
  } catch (err: any) {
    console.error("POST /api/doctor/alerts error:", err);
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
