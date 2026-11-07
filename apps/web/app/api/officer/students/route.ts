import { NextRequest, NextResponse } from "next/server";
import { PinAuthService } from "@/lib/auth/pin-service";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sessionToken = req.cookies.get("kiet_session")?.value;
    if (!sessionToken) {
      return NextResponse.json(
        { error: "Session expired: Please sign in again." },
        { status: 401 }
      );
    }

    const payload = PinAuthService.verifySessionToken(sessionToken);
    if (!payload || payload.role !== "officer") {
      return NextResponse.json(
        { error: "Access denied: Health Officer role required." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const period = searchParams.get("period") || "today";
    const anchorDateParam = searchParams.get("anchorDate");
    const tab = searchParams.get("tab") || "all";
    const branch = searchParams.get("branch") || "all";
    const year = searchParams.get("year") || "all";
    const statusParam = searchParams.get("status") || "all";
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const limit = parseInt(searchParams.get("limit") || "100", 10);

    const supabase = createAdminClient();
    const now = new Date();

    // 1. Fetch all currently open alerts
    const { data: openAlerts } = await supabase
      .from("alerts")
      .select("student_id, type")
      .in("status", ["open", "in_progress"]);

    const openAlertStudentIds = new Set((openAlerts || []).map((a) => a.student_id));
    const noResponseStudentIds = new Set(
      (openAlerts || []).filter((a) => a.type === "no_response").map((a) => a.student_id)
    );

    // 2. Fetch all recovery checks
    const { data: recoveryChecks } = await supabase
      .from("recovery_checks")
      .select("visit_id, student_id, answer, answered_at");

    const recoveryMap = new Map<string, any>();
    for (const rc of recoveryChecks || []) {
      recoveryMap.set(`${rc.visit_id}_${rc.student_id}`, rc);
      if (!recoveryMap.has(rc.student_id)) {
        recoveryMap.set(rc.student_id, rc);
      }
    }

    // 3. Fetch dose schedules with their events for adherence verification
    const { data: allDoses } = await supabase
      .from("dose_schedule")
      .select(`
        id,
        student_id,
        scheduled_at,
        dose_events ( response, responded_at )
      `);

    const dosesByStudent = new Map<string, any[]>();
    for (const d of allDoses || []) {
      const list = dosesByStudent.get(d.student_id) || [];
      list.push(d);
      dosesByStudent.set(d.student_id, list);
    }

    // 4. Fetch all visits with students, ordered by visit_date DESC
    let visitQuery = supabase
      .from("visits")
      .select(`
        id,
        visit_date,
        status,
        students!inner ( id, name, roll_number, branch, year, phone )
      `)
      .order("visit_date", { ascending: false });

    if (period !== "all") {
      const istOffset = 5.5 * 60 * 60 * 1000;
      const nowIst = new Date(now.getTime() + istOffset);
      const todayIstStr = nowIst.toISOString().slice(0, 10);
      const anchorDate = anchorDateParam || todayIstStr;

      const anchorStart = new Date(`${anchorDate}T00:00:00.000+05:30`);
      const anchorEnd = new Date(`${anchorDate}T23:59:59.999+05:30`);

      let periodStart = anchorStart;
      if (period === "7d") {
        const d = new Date(anchorStart);
        d.setDate(d.getDate() - 6);
        periodStart = d;
      } else if (period === "30d") {
        const d = new Date(anchorStart);
        d.setDate(d.getDate() - 29);
        periodStart = d;
      }
      visitQuery = visitQuery
        .gte("visit_date", periodStart.toISOString())
        .lte("visit_date", anchorEnd.toISOString());
    }

    const { data: visits } = await visitQuery;

    // 5. Group visits by student and calculate dynamic clinical status
    const studentMap = new Map<string, any>();
    for (const v of (visits as any[]) || []) {
      const s: any = Array.isArray(v.students) ? v.students[0] : v.students;
      if (!s || studentMap.has(s.id)) continue;

      const sDoses = dosesByStudent.get(s.id) || [];
      const rc = recoveryMap.get(`${v.id}_${s.id}`) || recoveryMap.get(s.id);
      const hasOpenAlert = openAlertStudentIds.has(s.id);
      const isNoResponse = noResponseStudentIds.has(s.id);

      // Adherence check: find past due doses
      const pastDoses = sDoses.filter((d) => new Date(d.scheduled_at) <= now);
      const missedDoses = pastDoses.filter((d) => {
        const ev = d.dose_events?.[0];
        if (!ev) {
          // If scheduled more than 2 hours ago and unlogged, flag as missed
          const scheduledMs = new Date(d.scheduled_at).getTime();
          return now.getTime() - scheduledMs > 2 * 3600 * 1000;
        }
        return ev.response === "missed" || ev.response === "not_taken";
      });

      // Course finished check: all scheduled doses are in the past (> 24 hours elapsed) OR visit is >= 3 days old with no further pending doses
      const lastDoseTime = sDoses.length > 0
        ? Math.max(...sDoses.map((d) => new Date(d.scheduled_at).getTime()))
        : 0;
      const visitAgeMs = now.getTime() - new Date(v.visit_date).getTime();
      const isCourseFinished = lastDoseTime > 0
        ? (now.getTime() - lastDoseTime > 24 * 3600 * 1000)
        : (visitAgeMs > 3 * 24 * 3600 * 1000);

      let current_status = "Active treatment";
      let isNeedsAttention = false;
      let isRecovered = false;

      if (isNoResponse) {
        current_status = "No response";
        isNeedsAttention = true;
      } else if (hasOpenAlert) {
        current_status = "Needs attention";
        isNeedsAttention = true;
      } else if (missedDoses.length >= 1) {
        current_status = `Missed ${missedDoses.length} dose${missedDoses.length > 1 ? "s" : ""}`;
        isNeedsAttention = true;
      } else if (
        rc?.answer === "better" ||
        v.status === "recovered" ||
        v.status === "completed" ||
        (isCourseFinished && missedDoses.length === 0)
      ) {
        current_status = "Recovered";
        isRecovered = true;
      } else if (v.status === "not_recovered" || rc?.answer === "same" || rc?.answer === "worse") {
        current_status = "Not recovered";
        isNeedsAttention = true;
      }

      studentMap.set(s.id, {
        student_id: s.id,
        name: s.name,
        roll_number: s.roll_number,
        branch: s.branch,
        year: s.year || 1,
        phone: s.phone || "+91 98765 43210",
        current_status,
        last_visit_date: v.visit_date,
        has_open_alert: isNeedsAttention,
        is_recovered: isRecovered,
        missed_doses_count: missedDoses.length,
      });
    }

    // If period is "all", also include students without visits
    if (period === "all") {
      const { data: allStudentsData } = await supabase
        .from("students")
        .select("id, name, roll_number, branch, year, phone")
        .order("name");

      for (const s of allStudentsData || []) {
        if (!studentMap.has(s.id)) {
          studentMap.set(s.id, {
            student_id: s.id,
            name: s.name,
            roll_number: s.roll_number,
            branch: s.branch,
            year: s.year || 1,
            phone: s.phone || "+91 98765 43210",
            current_status: "No visits",
            last_visit_date: null,
            has_open_alert: false,
            is_recovered: false,
            missed_doses_count: 0,
          });
        }
      }
    }

    let allStudents = Array.from(studentMap.values());

    // Calculate tab counts before filtering
    const countAll = allStudents.length;
    const countNeedsAttention = allStudents.filter(
      (s) => s.has_open_alert || s.current_status.startsWith("Missed") || s.current_status === "Needs attention" || s.current_status === "No response"
    ).length;
    const countActive = allStudents.filter(
      (s) => s.current_status === "Active treatment"
    ).length;
    const countRecovered = allStudents.filter(
      (s) => s.current_status === "Recovered" || s.current_status === "Completed"
    ).length;

    // Filter by tab
    if (tab === "needs_attention") {
      allStudents = allStudents.filter(
        (s) => s.has_open_alert || s.current_status.startsWith("Missed") || s.current_status === "Needs attention" || s.current_status === "No response"
      );
    } else if (tab === "active") {
      allStudents = allStudents.filter((s) => s.current_status === "Active treatment");
    } else if (tab === "recovered") {
      allStudents = allStudents.filter(
        (s) => s.current_status === "Recovered" || s.current_status === "Completed"
      );
    }

    // Filter by branch
    if (branch && branch !== "all") {
      allStudents = allStudents.filter((s) =>
        s.branch?.toLowerCase().includes(branch.toLowerCase())
      );
    }

    // Filter by year
    if (year && year !== "all") {
      allStudents = allStudents.filter((s) => String(s.year) === String(year));
    }

    // Filter by status dropdown
    if (statusParam && statusParam !== "all") {
      allStudents = allStudents.filter((s) =>
        s.current_status?.toLowerCase().replace(/\s+/g, "_") ===
        statusParam.toLowerCase().replace(/\s+/g, "_")
      );
    }

    // Filter by search
    if (search) {
      allStudents = allStudents.filter(
        (s) =>
          s.name.toLowerCase().includes(search) ||
          s.roll_number.toLowerCase().includes(search)
      );
    }

    return NextResponse.json({
      counts: {
        all: countAll,
        needs_attention: countNeedsAttention,
        active: countActive,
        recovered: countRecovered,
      },
      students: allStudents.slice(0, limit),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load officer students" },
      { status: 500 }
    );
  }
}
