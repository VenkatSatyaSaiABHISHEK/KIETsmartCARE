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
    const studentId = searchParams.get("studentId");
    if (!studentId) {
      return NextResponse.json({ history: [] });
    }

    const supabase = createAdminClient();

    let visits: any[] | null = null;
    const { data: primaryVisits, error: primaryError } = await supabase
      .from("visits")
      .select(`
        id,
        visit_date,
        problem_category,
        notes,
        status,
        doctor_id,
        profiles:doctor_id ( full_name ),
        visit_medications (
          id,
          label,
          dose,
          days,
          meal_relation,
          medicines ( name ),
          dose_schedule (
            id,
            scheduled_at,
            dose_events ( response )
          )
        ),
        recovery_checks ( answer )
      `)
      .eq("student_id", studentId)
      .order("visit_date", { ascending: false });

    if (primaryError) {
      console.warn("Primary doctor history query failed, using safe fallback:", primaryError.message);
      const { data: fallbackVisits, error: fallbackError } = await supabase
        .from("visits")
        .select(`
          id,
          visit_date,
          problem_category,
          notes,
          status,
          doctor_id,
          visit_medications ( id, dose, medicines ( name ) )
        `)
        .eq("student_id", studentId)
        .order("visit_date", { ascending: false });

      if (fallbackError) {
        console.error("Fallback doctor history query error:", fallbackError);
        return NextResponse.json({ error: fallbackError.message }, { status: 500 });
      }
      visits = fallbackVisits;
    } else {
      visits = primaryVisits;
    }

    const nowMs = Date.now();
    const history = (visits || []).map((v: any) => {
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

      let recoveryLabel = "In progress";
      if (v.status === "recovered" || recStatus === "better") {
        recoveryLabel = "Recovered";
      } else if (
        v.status === "needs_attention" ||
        recStatus === "same" ||
        recStatus === "worse" ||
        recStatus === "side_effect"
      ) {
        recoveryLabel = "Needs attention";
      } else if (courseCompleted) {
        recoveryLabel =
          totalDoses > 0 && takenDoses < totalDoses
            ? `Ended (${takenDoses}/${totalDoses} taken)`
            : "Course completed";
      } else if (totalDoses > 0) {
        recoveryLabel = `${takenDoses}/${totalDoses} doses`;
      }

      const p = Array.isArray(v.profiles) ? v.profiles[0] : v.profiles;

      return {
        id: v.id,
        visit_date: v.visit_date,
        problem_category: v.problem_category || "OPD Consultation",
        doctor_name: p?.full_name ? `Dr. ${p.full_name}` : "OPD Doctor",
        status: v.status || "active",
        recovery_status: recoveryLabel,
        doses_summary:
          totalDoses > 0 ? `${takenDoses}/${totalDoses} doses taken` : "Prescribed course",
        medications_summary: meds.join(", ") || "No medications",
      };
    });

    return NextResponse.json({ history });
  } catch (err: any) {
    console.error("GET /api/doctor/history error:", err);
    return NextResponse.json({ error: err?.message }, { status: 500 });
  }
}
