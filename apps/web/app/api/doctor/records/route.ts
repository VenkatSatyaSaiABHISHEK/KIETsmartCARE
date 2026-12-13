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
    if (!payload || (payload.role !== "doctor" && payload.role !== "admin")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim().toLowerCase();
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const supabase = createAdminClient();

    let candidateDoctorIds: string[] | null = null;
    if (payload.role === "doctor") {
      candidateDoctorIds = [payload.id];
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
    }

    let query = supabase
      .from("visits")
      .select(`
        id,
        visit_date,
        problem_category,
        notes,
        status,
        doctor_id,
        students!inner ( id, name, roll_number, branch ),
        profiles:doctor_id ( full_name ),
        visit_medications (
          label,
          dose,
          days,
          medicines ( name ),
          dose_schedule (
            id,
            scheduled_at,
            dose_events ( response )
          )
        ),
        recovery_checks ( answer )
      `)
      .eq("students.status", "active")
      .order("visit_date", { ascending: false });

    if (candidateDoctorIds) {
      query = query.in("doctor_id", candidateDoctorIds);
    }

    if (startDate) {
      query = query.gte("visit_date", `${startDate}T00:00:00.000Z`);
    }

    if (endDate) {
      query = query.lte("visit_date", `${endDate}T23:59:59.999Z`);
    }

    let visits: any[] | null = null;
    const { data: primaryVisits, error: primaryError } = await query.limit(100);

    if (primaryError) {
      console.warn("Primary doctor records query failed, using safe fallback:", primaryError.message);
      let fallbackQuery = supabase
        .from("visits")
        .select(`
          id,
          visit_date,
          problem_category,
          notes,
          status,
          doctor_id,
          students ( id, name, roll_number, branch ),
          visit_medications ( dose, medicines ( name ) )
        `)
        .order("visit_date", { ascending: false });

      if (candidateDoctorIds) {
        fallbackQuery = fallbackQuery.in("doctor_id", candidateDoctorIds);
      }
      if (startDate) {
        fallbackQuery = fallbackQuery.gte("visit_date", `${startDate}T00:00:00.000Z`);
      }
      if (endDate) {
        fallbackQuery = fallbackQuery.lte("visit_date", `${endDate}T23:59:59.999Z`);
      }

      const { data: fallbackVisits, error: fallbackError } = await fallbackQuery.limit(100);
      if (fallbackError) {
        console.error("Fallback doctor records query error:", fallbackError);
        return NextResponse.json({ error: fallbackError.message }, { status: 500 });
      }
      visits = fallbackVisits;
    } else {
      visits = primaryVisits;
    }

    const nowMs = Date.now();
    let records = (visits || []).map((v: any) => {
      const s = Array.isArray(v.students) ? v.students[0] : v.students;
      const p = Array.isArray(v.profiles) ? v.profiles[0] : v.profiles;
      const vMeds = v.visit_medications || [];
      const meds = vMeds.map((vm: any) => {
        const m = Array.isArray(vm.medicines) ? vm.medicines[0] : vm.medicines;
        const medName = m?.name || vm.label;
        return medName ? `${medName} ${vm.dose || ""}`.trim() : "Medication";
      });

      const allDoses = vMeds.flatMap((vm: any) => vm.dose_schedule || []);
      const totalDoses = allDoses.length;
      const takenDoses = allDoses.filter((d: any) => {
        const ev = Array.isArray(d.dose_events) ? d.dose_events[0] : d.dose_events;
        return ev?.response === "taken" || ev?.response === "taken_late";
      }).length;
      const lastDoseMs = allDoses.reduce((max: number, d: any) => {
        const t = d.scheduled_at ? new Date(d.scheduled_at).getTime() : 0;
        return t > max ? t : max;
      }, 0);
      const maxDays = vMeds.reduce((max: number, vm: any) => Math.max(max, vm.days || 1), 1);
      const fallbackEndMs = new Date(v.visit_date).getTime() + maxDays * 24 * 60 * 60 * 1000;
      const courseCompleted =
        totalDoses > 0 ? lastDoseMs > 0 && lastDoseMs < nowMs : fallbackEndMs < nowMs;

      const recCheck = Array.isArray(v.recovery_checks)
        ? v.recovery_checks[0]
        : v.recovery_checks;
      const recStatus = recCheck?.answer;

      let outcomeLabel = "In progress";
      if (v.status === "recovered" || recStatus === "better") {
        outcomeLabel = "Recovered";
      } else if (
        v.status === "needs_attention" ||
        recStatus === "same" ||
        recStatus === "worse" ||
        recStatus === "side_effect"
      ) {
        outcomeLabel = "Needs attention";
      } else if (courseCompleted) {
        if (totalDoses > 0 && takenDoses === totalDoses) {
          outcomeLabel = "Course completed";
        } else if (totalDoses > 0) {
          outcomeLabel = `Course ended (${takenDoses}/${totalDoses} taken)`;
        } else {
          outcomeLabel = "Course completed";
        }
      } else if (totalDoses > 0) {
        outcomeLabel = `In progress (${takenDoses}/${totalDoses} doses)`;
      }

      const dosesSummary =
        totalDoses > 0
          ? `${takenDoses} of ${totalDoses} doses taken${courseCompleted ? " · Course ended" : ""}`
          : courseCompleted
          ? "Course ended"
          : "Prescribed";

      return {
        id: v.id,
        visit_date: v.visit_date,
        student_id: s?.id,
        student_name: s?.name || "Student",
        roll_number: s?.roll_number || "—",
        branch: s?.branch || "Campus",
        problem_category: v.problem_category || "General Health",
        clinical_notes: v.notes || "OPD consultation",
        doctor_name: p?.full_name ? `Dr. ${p.full_name}` : "OPD Doctor",
        status: v.status || "active",
        recovery_response: outcomeLabel,
        doses_summary: dosesSummary,
        medications: meds,
      };
    });

    if (search) {
      records = records.filter(
        (r) =>
          r.student_name.toLowerCase().includes(search) ||
          r.roll_number.toLowerCase().includes(search) ||
          r.problem_category.toLowerCase().includes(search)
      );
    }

    return NextResponse.json({ records });
  } catch (err: any) {
    console.error("GET /api/doctor/records error:", err);
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
