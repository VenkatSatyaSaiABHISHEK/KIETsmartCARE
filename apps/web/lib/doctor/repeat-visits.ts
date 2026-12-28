import { SupabaseClient } from "@supabase/supabase-js";

export interface RepeatVisitAlert {
  id: string;
  visit_ids: string[];
  student_id: string;
  student_name: string;
  roll_number: string;
  phone: string;
  problem_category: string;
  reason: string;
  reported_at: string;
  severity: "high";
  status: "open";
  medicines: string[];
  visit_count_4d: number;
  visited_today: boolean;
}

export async function getRepeatVisitAlerts(
  supabase: SupabaseClient,
  candidateDoctorIds: string[]
): Promise<{
  alerts: RepeatVisitAlert[];
  repeatedTodayCount: number;
}> {
  const fourDaysAgoIso = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString();

  const istOffset = 5.5 * 60 * 60 * 1000;
  const todayStr = new Date(Date.now() + istOffset).toISOString().slice(0, 10);
  const startOfTodayMs = new Date(`${todayStr}T00:00:00.000+05:30`).getTime();

  const { data: recentVisits, error } = await supabase
    .from("visits")
    .select(`
      id,
      student_id,
      visit_date,
      problem_category,
      students!inner ( id, name, roll_number, phone, status ),
      visit_medications (
        label,
        medicines ( name )
      )
    `)
    .in("doctor_id", candidateDoctorIds)
    .gte("visit_date", fourDaysAgoIso)
    .neq("problem_category", "Diagnostic Alarm Test")
    .eq("students.status", "active")
    .order("visit_date", { ascending: false });

  if (error || !recentVisits || recentVisits.length === 0) {
    return { alerts: [], repeatedTodayCount: 0 };
  }

  const visitIds = recentVisits.map((v: any) => v.id);
  const { data: reviewedLogs } = await supabase
    .from("audit_logs")
    .select("record_id")
    .eq("table_name", "visits")
    .eq("action", "REPEAT_ALERT_REVIEWED")
    .in("record_id", visitIds);

  const reviewedSet = new Set((reviewedLogs || []).map((r: any) => r.record_id));

  const byStudent = new Map<string, any[]>();
  for (const v of recentVisits) {
    const list = byStudent.get(v.student_id) || [];
    list.push(v);
    byStudent.set(v.student_id, list);
  }

  const alerts: RepeatVisitAlert[] = [];
  let repeatedTodayCount = 0;

  for (const [studentId, studentVisits] of byStudent.entries()) {
    // Only trigger when a student visited 2 or more times within 4 days
    if (studentVisits.length < 2) continue;

    const latestVisit = studentVisits[0];
    // If the latest visit was already marked reviewed, don't alert again until a newer visit arrives
    if (reviewedSet.has(latestVisit.id)) continue;

    const s = Array.isArray(latestVisit.students)
      ? latestVisit.students[0]
      : latestVisit.students;

    const medsSet = new Set<string>();
    const diagSet = new Set<string>();
    let visitedToday = false;

    for (const v of studentVisits) {
      if (new Date(v.visit_date).getTime() >= startOfTodayMs) {
        visitedToday = true;
      }
      if (v.problem_category) diagSet.add(v.problem_category);
      for (const vm of v.visit_medications || []) {
        const m = Array.isArray(vm.medicines) ? vm.medicines[0] : vm.medicines;
        const name = m?.name || vm.label;
        if (name) medsSet.add(name);
      }
    }

    if (visitedToday) {
      repeatedTodayCount += 1;
    }

    alerts.push({
      id: latestVisit.id,
      visit_ids: studentVisits.map((v: any) => v.id),
      student_id: studentId,
      student_name: s?.name || "Student",
      roll_number: s?.roll_number || "—",
      phone: s?.phone || "+91 98765 43210",
      problem_category: Array.from(diagSet).join(", ") || "Repeat Visit",
      reason: `Visited ${studentVisits.length} times in 4 days — contact student`,
      reported_at: latestVisit.visit_date,
      severity: "high",
      status: "open",
      medicines: Array.from(medsSet),
      visit_count_4d: studentVisits.length,
      visited_today: visitedToday,
    });
  }

  return { alerts, repeatedTodayCount };
}
