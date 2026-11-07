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
    const period = searchParams.get("period") || "today"; // 'today' | '7d' | '30d'
    const anchorDateParam = searchParams.get("anchorDate"); // YYYY-MM-DD

    const supabase = createAdminClient();

    // Timezone: Asia/Kolkata
    const now = new Date();
    const istOffset = 5.5 * 60 * 60 * 1000;
    const nowIst = new Date(now.getTime() + istOffset);
    const todayIstStr = nowIst.toISOString().slice(0, 10);
    const anchorDate = anchorDateParam || todayIstStr;

    // Period boundaries in IST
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
    const periodEnd = anchorEnd;

    // Execute queries in parallel
    const [
      openRedAlertsRes,
      noResponseAlertsRes,
      allOpenAlertsRes,
      allVisitsRes,
      periodVisitsRes,
      sevenDayVisitsRes,
      dosesRes,
      allDosesRes,
      recoveryChecksRes,
      needsCallRes,
    ] = await Promise.all([
      // Open red alerts right now
      supabase
        .from("alerts")
        .select("id, student_id", { count: "exact" })
        .in("status", ["open", "in_progress"])
        .eq("severity", "red"),

      // No response alerts right now
      supabase
        .from("alerts")
        .select("student_id", { count: "exact" })
        .in("status", ["open", "in_progress"])
        .eq("type", "no_response"),

      // Total open alerts for masthead
      supabase
        .from("alerts")
        .select("id", { count: "exact", head: true })
        .in("status", ["open", "in_progress"]),

      // All visits to evaluate course statuses
      supabase
        .from("visits")
        .select("id, student_id, status, visit_date, students(id, name, roll_number, branch, phone)")
        .order("visit_date", { ascending: false }),

      // Visits in this period
      supabase
        .from("visits")
        .select("id, student_id, problem_category, status, visit_date")
        .gte("visit_date", periodStart.toISOString())
        .lte("visit_date", periodEnd.toISOString()),

      // Visits in the last 7 days ending at anchorDate
      supabase
        .from("visits")
        .select("student_id, visit_date")
        .gte("visit_date", new Date(anchorStart.getTime() - 6 * 86400000).toISOString())
        .lte("visit_date", anchorEnd.toISOString()),

      // Doses scheduled up to now within period
      supabase
        .from("dose_schedule")
        .select(`
          id,
          student_id,
          scheduled_at,
          dose_events ( response, responded_at )
        `)
        .gte("scheduled_at", periodStart.toISOString())
        .lte("scheduled_at", now.toISOString()),

      // All scheduled doses for all active students
      supabase
        .from("dose_schedule")
        .select(`
          id,
          student_id,
          scheduled_at,
          dose_events ( response, responded_at )
        `),

      // Recovery checks
      supabase
        .from("recovery_checks")
        .select("visit_id, student_id, answer, answered_at"),

      // Needs a call now: open alerts sorted longest waiting first
      supabase
        .from("alerts")
        .select(`
          id,
          type,
          severity,
          created_at,
          students ( id, name, roll_number, branch, phone )
        `)
        .in("status", ["open", "in_progress"])
        .order("created_at", { ascending: true }),
    ]);

    // Map recovery checks by visit_id and student_id
    const recoveryMap = new Map<string, any>();
    for (const rc of recoveryChecksRes.data || []) {
      recoveryMap.set(`${rc.visit_id}_${rc.student_id}`, rc);
      if (!recoveryMap.has(rc.student_id)) {
        recoveryMap.set(rc.student_id, rc);
      }
    }

    // Map all doses by student
    const allDosesByStudent = new Map<string, any[]>();
    for (const d of allDosesRes.data || []) {
      const list = allDosesByStudent.get(d.student_id) || [];
      list.push(d);
      allDosesByStudent.set(d.student_id, list);
    }

    const openAlertStudentIds = new Set(
      (openRedAlertsRes.data || []).map((a: any) => a.student_id)
    );

    // Analyze clinical state per student
    const allVisits = allVisitsRes.data || [];
    const studentVisitMap = new Map<string, any>();
    for (const v of allVisits) {
      if (!studentVisitMap.has(v.student_id)) {
        studentVisitMap.set(v.student_id, v);
      }
    }

    let dynamicActiveCount = 0;
    let dynamicRecoveredCount = 0;
    let dynamicNeedsAttentionCount = 0;
    const additionalNeedsCallStudents: any[] = [];

    for (const [studentId, visit] of studentVisitMap.entries()) {
      const s = Array.isArray(visit.students) ? visit.students[0] : visit.students;
      const sDoses = allDosesByStudent.get(studentId) || [];
      const rc = recoveryMap.get(`${visit.id}_${studentId}`) || recoveryMap.get(studentId);

      // Adherence: find past scheduled doses
      const pastDoses = sDoses.filter((d) => new Date(d.scheduled_at) <= now);
      const missedDoses = pastDoses.filter((d) => {
        const ev = d.dose_events?.[0];
        if (!ev) {
          const scheduledMs = new Date(d.scheduled_at).getTime();
          return now.getTime() - scheduledMs > 2 * 3600 * 1000;
        }
        return ev.response === "missed" || ev.response === "not_taken";
      });

      // Course finished check: all doses are past by at least 24h OR visit is >= 3 days old with no further pending doses
      const lastDoseTime = sDoses.length > 0
        ? Math.max(...sDoses.map((d) => new Date(d.scheduled_at).getTime()))
        : 0;
      const visitAgeMs = now.getTime() - new Date(visit.visit_date).getTime();
      const isCourseFinished = lastDoseTime > 0
        ? (now.getTime() - lastDoseTime > 24 * 3600 * 1000)
        : (visitAgeMs > 3 * 24 * 3600 * 1000);

      const hasAlert = openAlertStudentIds.has(studentId);

      // Priority 1: Missed Doses / Non-Adherence
      if (missedDoses.length >= 1) {
        dynamicNeedsAttentionCount++;
        additionalNeedsCallStudents.push({
          student_id: studentId,
          student_name: s?.name || "Student",
          roll_number: s?.roll_number || "N/A",
          branch: s?.branch || "N/A",
          phone: s?.phone || "+91 98765 43210",
          reason: `Missed ${missedDoses.length} dose${missedDoses.length > 1 ? "s" : ""}`,
          severity: "red",
          created_at: missedDoses[0]?.scheduled_at || now.toISOString(),
        });
      }
      // Priority 2: Symptoms Not Improved / Reported Worse
      else if (rc?.answer === "same" || rc?.answer === "worse" || visit.status === "not_recovered") {
        dynamicNeedsAttentionCount++;
        additionalNeedsCallStudents.push({
          student_id: studentId,
          student_name: s?.name || "Student",
          roll_number: s?.roll_number || "N/A",
          branch: s?.branch || "N/A",
          phone: s?.phone || "+91 98765 43210",
          reason: rc?.answer === "worse" ? "Reported worse" : "Symptoms not improved",
          severity: "red",
          created_at: rc?.answered_at || visit.visit_date,
        });
      }
      // Priority 3: Recovered / Course Finished With No Issues
      else if (rc?.answer === "better" || visit.status === "recovered" || (isCourseFinished && missedDoses.length === 0 && !hasAlert)) {
        dynamicRecoveredCount++;
      }
      // Priority 4: Ongoing Active Treatment
      else {
        dynamicActiveCount++;
      }
    }

    // Build Needs Call list (Alerts + Additional Students needing outreach)
    const needsCall: any[] = (needsCallRes.data || []).map((a: any) => ({
      id: a.id,
      student_id: a.students?.id,
      student_name: a.students?.name || "Student",
      roll_number: a.students?.roll_number || "N/A",
      branch: a.students?.branch || "N/A",
      phone: a.students?.phone || "+91 98765 43210",
      reason: a.type,
      severity: a.severity,
      created_at: a.created_at,
    }));

    // Add missed dose and symptom escalation students if not already present
    const existingCallStudentIds = new Set(needsCall.map((c) => c.student_id));
    for (const extra of additionalNeedsCallStudents) {
      if (!existingCallStudentIds.has(extra.student_id)) {
        needsCall.push({
          id: `outreach_${extra.student_id}`,
          student_id: extra.student_id,
          student_name: extra.student_name,
          roll_number: extra.roll_number,
          branch: extra.branch,
          phone: extra.phone,
          reason: extra.reason,
          severity: extra.severity,
          created_at: extra.created_at,
        });
      }
    }

    const openAlertsCount = (openRedAlertsRes.count || 0) + dynamicNeedsAttentionCount;
    const noResponseCount = noResponseAlertsRes.count || 0;
    const totalOpenAlerts = (allOpenAlertsRes.count || 0) + dynamicNeedsAttentionCount;
    const activeTreatmentsCount = dynamicActiveCount + dynamicNeedsAttentionCount;

    // This period metrics
    const periodVisits = periodVisitsRes.data || [];
    const distinctStudentsThisPeriod = new Set(periodVisits.map((v) => v.student_id)).size;
    const recoveredThisPeriod = Math.max(dynamicRecoveredCount, periodVisits.filter((v) => v.status === "recovered").length);
    const notRecoveredThisPeriod = periodVisits.filter((v) => v.status === "not_recovered").length;

    // Doses confirmed
    const doses = dosesRes.data || [];
    const dosesDue = doses.length;
    const dosesConfirmed = doses.filter((d: any) => {
      const resp = d.dose_events?.[0]?.response;
      return resp === "taken" || resp === "taken_late";
    }).length;

    // Last 7 days strip
    const last7Days: any[] = [];
    const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    for (let i = 6; i >= 0; i--) {
      const target = new Date(anchorStart);
      target.setDate(target.getDate() - i);
      const targetDateStr = target.toISOString().slice(0, 10);
      const dayStart = new Date(`${targetDateStr}T00:00:00.000+05:30`);
      const dayEnd = new Date(`${targetDateStr}T23:59:59.999+05:30`);

      const dayVisits = (sevenDayVisitsRes.data || []).filter((v) => {
        const vd = new Date(v.visit_date);
        return vd >= dayStart && vd <= dayEnd;
      });

      const uniqueStudentsDay = new Set(dayVisits.map((v) => v.student_id)).size;

      last7Days.push({
        date: targetDateStr,
        weekday: weekdays[target.getDay()],
        day_number: `${target.getDate()} ${monthNames[target.getMonth()]}`,
        students_seen: uniqueStudentsDay,
        is_anchor: targetDateStr === anchorDate,
      });
    }

    // Common Problems (Top 5 categories with auto-widening)
    let problemVisits = periodVisits;
    let widened = false;
    let commonStart = periodStart.toISOString().slice(0, 10);
    let commonEnd = anchorDate;

    if (problemVisits.length === 0) {
      // Widen to 30 days
      const thirtyDaysAgo = new Date(anchorStart.getTime() - 29 * 86400000);
      const { data: thirtyDayData } = await supabase
        .from("visits")
        .select("problem_category, visit_date")
        .gte("visit_date", thirtyDaysAgo.toISOString())
        .lte("visit_date", anchorEnd.toISOString());

      if (thirtyDayData && thirtyDayData.length > 0) {
        problemVisits = thirtyDayData as any;
        widened = true;
        commonStart = thirtyDaysAgo.toISOString().slice(0, 10);
      } else {
        // Widen to all-time
        const { data: allTimeData } = await supabase
          .from("visits")
          .select("problem_category, visit_date")
          .order("visit_date", { ascending: false })
          .limit(100);

        if (allTimeData && allTimeData.length > 0) {
          problemVisits = allTimeData as any;
          widened = true;
          commonStart = allTimeData[allTimeData.length - 1].visit_date.slice(0, 10);
          commonEnd = allTimeData[0].visit_date.slice(0, 10);
        }
      }
    }

    // Normalization mapping with dynamic aliases from problem_aliases table
    const { data: dbAliases } = await supabase
      .from("problem_aliases")
      .select("alias, canonical");

    const aliasMap = new Map<string, string>();
    if (dbAliases) {
      for (const a of dbAliases) {
        aliasMap.set(a.alias.toLowerCase().trim(), a.canonical);
      }
    }

    const problemCounts: Record<string, number> = {};
    for (const v of problemVisits) {
      const raw = (v.problem_category || "").trim();
      if (!raw) continue;
      const lower = raw.toLowerCase();
      let normalized: string = aliasMap.get(lower) || "";

      if (!normalized) {
        for (const [al, can] of aliasMap.entries()) {
          if (lower.includes(al)) {
            normalized = can;
            break;
          }
        }
      }

      if (!normalized) {
        if (lower.includes("fever") || lower.includes("viral")) normalized = "Acute Viral Illness";
        else if (lower.includes("cough") || lower.includes("cold") || lower.includes("bronchial")) normalized = "Cold & Cough Congestion";
        else if (lower.includes("stomach") || lower.includes("gastric") || lower.includes("acidity")) normalized = "Acute Acidity & Gastritis";
        else if (lower.includes("headache") || lower.includes("migraine")) normalized = "Headache";
        else if (lower.includes("injury") || lower.includes("sprain")) normalized = "Physical Injury / Sprain";
        else if (lower.includes("diarrhea") || lower.includes("vomit")) normalized = "Acute Gastroenteritis";
        else {
          normalized = raw.charAt(0).toUpperCase() + raw.slice(1);
        }
      }

      problemCounts[normalized] = (problemCounts[normalized] || 0) + 1;
    }

    const commonProblemsItems = Object.entries(problemCounts)
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const responsePayload = {
      anchor_date: anchorDate,
      period,
      period_start: periodStart.toISOString(),
      period_end: periodEnd.toISOString(),
      needs_action: {
        open_alerts: openAlertsCount,
        no_response: noResponseCount,
      },
      under_treatment: {
        active: activeTreatmentsCount,
        doses_confirmed: dosesConfirmed,
        doses_due: dosesDue,
      },
      this_period: {
        students_seen: distinctStudentsThisPeriod,
        recovered: recoveredThisPeriod,
        not_recovered: notRecoveredThisPeriod,
      },
      last_7_days: last7Days,
      common_problems: {
        start_date: commonStart,
        end_date: commonEnd,
        widened,
        items: commonProblemsItems,
      },
      needs_call: needsCall,
      open_alert_count: totalOpenAlerts,
    };

    return NextResponse.json(responsePayload, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load officer dashboard" },
      { status: 500 }
    );
  }
}
