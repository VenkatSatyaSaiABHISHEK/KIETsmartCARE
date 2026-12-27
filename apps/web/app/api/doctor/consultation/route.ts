import { NextRequest, NextResponse } from "next/server";
import { PinAuthService } from "@/lib/auth/pin-service";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const sessionToken = req.cookies.get("kiet_session")?.value;
    if (!sessionToken) {
      return NextResponse.json({ error: "Unauthorized: Session expired" }, { status: 401 });
    }

    const payload = PinAuthService.verifySessionToken(sessionToken);
    if (!payload || payload.role !== "doctor") {
      return NextResponse.json({ error: "Forbidden: Doctor role required" }, { status: 403 });
    }

    const body = await req.json();
    const {
      student_id,
      problems, // string[]
      problem_category, // fallback string
      other_problem,
      consultation_seconds = 0,
      follow_up_date,
      tablet_groups = [], // Array<{ label: string, tablets_per_dose: number, total_doses: number, schedule: Array<{ slot: string, scheduled_at: string, meal_relation: string, tablets: number, dose_number: number }> }>
    } = body;

    if (!student_id || (!problems && !problem_category)) {
      return NextResponse.json(
        { error: "Missing required consultation parameters" },
        { status: 400 }
      );
    }

    const activeProblems: string[] = Array.isArray(problems) && problems.length > 0
      ? problems
      : [problem_category || "General Health"];

    const primaryCategory = activeProblems[0] || "General Health";

    const supabase = createAdminClient();

    // Resolve valid doctor profile ID from profiles table
    let doctorId = payload.id;
    const { data: directProfile } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", doctorId)
      .maybeSingle();

    if (!directProfile) {
      // Find matching doctor profile in profiles
      const { data: matchedDoc } = await supabase
        .from("profiles")
        .select("id")
        .eq("role", "doctor")
        .ilike("full_name", "%Alok%")
        .maybeSingle();

      if (matchedDoc) {
        doctorId = matchedDoc.id;
      } else {
        const { data: fallbackDoc } = await supabase
          .from("profiles")
          .select("id")
          .eq("role", "doctor")
          .limit(1)
          .maybeSingle();
        if (fallbackDoc) {
          doctorId = fallbackDoc.id;
        }
      }
    }

    // 1. Insert Visit Record
    const { data: visit, error: visitErr } = await supabase
      .from("visits")
      .insert({
        student_id,
        doctor_id: doctorId,
        problem_category: primaryCategory,
        problems: activeProblems,
        other_problem: other_problem || null,
        consultation_seconds: Math.max(0, parseInt(consultation_seconds) || 0),
        follow_up_date: follow_up_date ? new Date(follow_up_date).toISOString() : null,
        status: "active",
      })
      .select("id")
      .single();

    if (visitErr || !visit) {
      console.error("Failed to insert visit:", visitErr);
      return NextResponse.json(
        { error: `Failed to record visit: ${visitErr?.message || "Database error"}` },
        { status: 500 }
      );
    }

    // 1b. Cancel/supersede any previous active visits & future alarms for this student
    // so yesterday's tablets never overlap with today's new prescription
    try {
      const { data: prevActiveVisits } = await supabase
        .from("visits")
        .select("id")
        .eq("student_id", student_id)
        .eq("status", "active")
        .neq("id", visit.id);

      const prevVisitIds = (prevActiveVisits || []).map((v: any) => v.id);
      if (prevVisitIds.length > 0) {
        await supabase
          .from("visits")
          .update({ status: "recovered", updated_at: new Date().toISOString() })
          .in("id", prevVisitIds);

        const { data: oldMeds } = await supabase
          .from("visit_medications")
          .select("id")
          .in("visit_id", prevVisitIds);

        const oldMedIds = (oldMeds || []).map((m: any) => m.id);
        if (oldMedIds.length > 0) {
          // Delete all future/pending scheduled alarms for the superseded visits
          await supabase
            .from("dose_schedule")
            .delete()
            .in("visit_medication_id", oldMedIds)
            .gte("scheduled_at", new Date().toISOString());
        }
      }
    } catch (cleanupErr) {
      console.warn("Superseded visit cleanup warning:", cleanupErr);
    }

    // 2. Insert Tablet Groups and Schedule
    for (let i = 0; i < tablet_groups.length; i++) {
      const group = tablet_groups[i];
      const label = group.label || `Tablet ${i + 1}`;
      const tabletsPerDose = Math.min(5, Math.max(1, group.tablets_per_dose || 1));
      const freq: string = typeof group.frequency === "string" ? group.frequency.toUpperCase() : "";
      const isSos = freq === "SOS";
      const totalDoses = isSos ? 1 : Math.min(7, Math.max(1, group.total_doses || 1));
      const schedule = isSos ? [] : (group.schedule || []);
      const freqLabel =
        freq === "SOS"
          ? "SOS (In need)"
          : freq === "OD" || freq === "BID" || freq === "TID" || freq === "QID"
          ? freq
          : `${totalDoses}x`;
      const timesPerDay =
        freq === "OD" ? 1 : freq === "BID" ? 2 : freq === "TID" ? 3 : freq === "QID" ? 4 : isSos ? 1 : Math.min(4, Math.max(1, schedule.length));

      // Insert into visit_medications
      const { data: vmData, error: vmErr } = await supabase
        .from("visit_medications")
        .insert({
          visit_id: visit.id,
          medicine_id: group.medicine_id || null,
          label,
          dose: `${tabletsPerDose} tablet${tabletsPerDose > 1 ? "s" : ""} • ${freqLabel}`,
          tablets_per_dose: tabletsPerDose,
          total_doses: totalDoses,
          planned_slots: schedule,
          times_per_day: timesPerDay,
          meal_relation: schedule[0]?.meal_relation || "after",
          days: isSos ? 1 : Math.max(1, Math.ceil(schedule.length / 2)),
          quantity_handed_over: totalDoses * tabletsPerDose,
        })
        .select("id")
        .single();

      if (vmErr) {
        console.warn("Failed to insert visit_medications:", vmErr);
      }

      // Bulk-insert explicit dose_schedule rows with exact :00.000 ms timestamps (skipped for SOS)
      if (!isSos && vmData && schedule.length > 0) {
        const doseRows = schedule.map((slotItem: any) => {
          const dt = new Date(slotItem.scheduled_at);
          if (!isNaN(dt.getTime())) dt.setSeconds(0, 0);
          return {
            visit_medication_id: vmData.id,
            student_id,
            scheduled_at: !isNaN(dt.getTime()) ? dt.toISOString() : slotItem.scheduled_at,
            slot: slotItem.slot || "morning",
            tablets: slotItem.tablets || tabletsPerDose,
            meal_relation: slotItem.meal_relation || "after",
            group_key: label,
          };
        });
        const { error: doseInsertErr } = await supabase.from("dose_schedule").insert(doseRows);
        if (doseInsertErr) {
          console.warn("Failed to bulk insert dose_schedule:", doseInsertErr);
        }
      }
    }

    // 3. Recovery check scheduled after last dose
    try {
      await supabase.from("recovery_checks").insert({
        visit_id: visit.id,
        student_id,
      });
    } catch {
      // Non-critical
    }

    // 4. Audit Log
    try {
      await supabase.from("audit_logs").insert({
        user_id: doctorId,
        action: "CREATE",
        table_name: "visits",
        record_id: visit.id,
        metadata: {
          problems: activeProblems,
          student_id,
          tablet_groups_count: tablet_groups.length,
          consultation_seconds,
        },
      });
    } catch {
      // Non-critical
    }

    // 5. Remote High-Priority Push to Student's Phone (wakes closed app in hostel room)
    try {
      const { data: devices } = await supabase
        .from("devices")
        .select("expo_push_token")
        .eq("student_id", student_id);

      const tokens = (devices || [])
        .map((d: any) => d.expo_push_token)
        .filter((t: string) => t && t.startsWith("ExponentPushToken["));

      if (tokens.length > 0) {
        const medNames = tablet_groups
          .map((g: any) => g.label || "Medicine")
          .filter(Boolean)
          .join(", ");
        const silentSyncMessages = tokens.map((to: string) => ({
          to,
          priority: "high",
          _contentAvailable: true,
          data: {
            type: "SYNC_ALARMS",
            visitId: visit.id,
            studentId: student_id,
          },
        }));
        const messages = tokens.map((to: string) => ({
          to,
          title: "New Campus Clinic Prescription",
          body: `${primaryCategory}: ${medNames || "Medicines"} — alarms synced to your phone.`,
          sound: "chime_reminder",
          priority: "high",
          channelId: "kiet_medicine_reminders_v5",
          data: {
            type: "NEW_PRESCRIPTION",
            visitId: visit.id,
            studentId: student_id,
          },
        }));

        await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Accept-Encoding": "gzip, deflate",
            "Content-Type": "application/json",
          },
          body: JSON.stringify([...silentSyncMessages, ...messages]),
        }).catch(() => {});
      }
    } catch {
      // Non-critical
    }

    return NextResponse.json({
      success: true,
      visitId: visit.id,
      message: "Consultation and dose schedule recorded successfully.",
    });
  } catch (err: any) {
    console.error("POST /api/doctor/consultation error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to record consultation" },
      { status: 500 }
    );
  }
}
