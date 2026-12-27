import { NextRequest, NextResponse } from "next/server";
import { PinAuthService } from "@/lib/auth/pin-service";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const sessionToken = req.cookies.get("kiet_session")?.value;
    if (!sessionToken) {
      return NextResponse.json(
        { error: "Session expired. Please sign in as a doctor or admin." },
        { status: 401 }
      );
    }

    const payload = PinAuthService.verifySessionToken(sessionToken);
    if (!payload || (payload.role !== "doctor" && payload.role !== "admin")) {
      return NextResponse.json(
        { error: "Doctor role required." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { rollNumber, minutesOffset = 2, customTime, tabletLabel = "Tablet 1" } = body;

    const cleanRoll = rollNumber?.trim();
    if (!cleanRoll) {
      return NextResponse.json(
        { error: "Please provide a valid student roll number." },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // 1. Find student
    const { data: student, error: studentErr } = await supabase
      .from("students")
      .select("id, roll_number, name, branch, year, phone")
      .ilike("roll_number", cleanRoll)
      .eq("status", "active")
      .maybeSingle();

    if (studentErr || !student) {
      return NextResponse.json(
        { error: `No student found with roll number "${cleanRoll}".` },
        { status: 404 }
      );
    }

    // 2. Resolve Doctor ID
    let doctorId = payload.id;
    const { data: docProfile } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("id", doctorId)
      .maybeSingle();

    if (!docProfile) {
      const { data: fallbackDoctor } = await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("role", "doctor")
        .limit(1)
        .maybeSingle();

      if (fallbackDoctor) {
        doctorId = fallbackDoctor.id;
      }
    }

    // 3. Compute target alarm timestamp strictly in Asia/Kolkata timezone (+05:30)
    const now = new Date();
    let targetDate: Date;

    if (customTime && customTime.includes(":")) {
      const [rawH, rawM] = customTime.split(":").map(Number);
      const h = isNaN(rawH) ? 0 : rawH;
      const m = isNaN(rawM) ? 0 : rawM;

      // Extract current YYYY-MM-DD in Asia/Kolkata
      const kolkataDateStr = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now); // "YYYY-MM-DD"

      const isoKolkata = `${kolkataDateStr}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+05:30`;
      targetDate = new Date(isoKolkata);

      // If that time today in IST is already past by more than 1 minute, schedule for tomorrow in IST
      if (targetDate.getTime() <= now.getTime() - 60000) {
        targetDate = new Date(targetDate.getTime() + 24 * 60 * 60 * 1000);
      }
    } else {
      const offsetMinutes = Math.max(1, Number(minutesOffset) || 2);
      targetDate = new Date(now.getTime() + offsetMinutes * 60 * 1000);
      targetDate.setSeconds(0, 0); // Align cleanly to exact minute boundary
    }

    const scheduledIso = targetDate.toISOString();

    const kolkataHourStr = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hourCycle: "h23",
    }).format(targetDate);
    const kolkataHour = parseInt(kolkataHourStr, 10);
    const slot =
      kolkataHour < 12 ? "morning" : kolkataHour < 17 ? "afternoon" : kolkataHour < 21 ? "evening" : "night";

    // 4. Create or reuse an active test visit (ensure < 4 medications to respect database limit)
    const { data: existingVisit } = await supabase
      .from("visits")
      .select("id")
      .eq("student_id", student.id)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let visitId: string | null = null;

    if (existingVisit) {
      const { count } = await supabase
        .from("visit_medications")
        .select("id", { count: "exact", head: true })
        .eq("visit_id", existingVisit.id);

      // Stay strictly below 3 medications per visit to guarantee no database trigger is ever tripped
      if ((count ?? 0) < 3) {
        visitId = existingVisit.id;
      } else {
        // Mark previous test visit as completed to roll over smoothly
        await supabase
          .from("visits")
          .update({ status: "completed" })
          .eq("id", existingVisit.id);
      }
    }

    if (!visitId) {
      const { data: newVisit, error: visitErr } = await supabase
        .from("visits")
        .insert({
          student_id: student.id,
          doctor_id: doctorId,
          visit_date: now.toISOString(),
          status: "active",
          problem_category: "Diagnostic Alarm Test",
        })
        .select("id")
        .single();

      if (visitErr) {
        console.error("Visit insert error:", visitErr);
        return NextResponse.json({ error: visitErr.message }, { status: 500 });
      }
      visitId = newVisit.id;
    }

    // 5. Create visit medication
    const { data: visitMed, error: medErr } = await supabase
      .from("visit_medications")
      .insert({
        visit_id: visitId,
        label: tabletLabel,
        dose: "1 tablet",
        days: 1,
        meal_relation: "after",
        times_per_day: 1,
      })
      .select("id")
      .single();

    if (medErr) {
      console.error("Visit medication error:", medErr);
      return NextResponse.json({ error: medErr.message }, { status: 500 });
    }

    // 6. Insert dose schedule trigger
    const { data: scheduledDose, error: schedErr } = await supabase
      .from("dose_schedule")
      .insert({
        visit_medication_id: visitMed.id,
        student_id: student.id,
        scheduled_at: scheduledIso,
        slot,
        tablets: 1,
        meal_relation: "after",
        group_key: `test_${Date.now()}`,
      })
      .select("id, scheduled_at, slot")
      .single();

    if (schedErr) {
      console.error("Schedule error:", schedErr);
      return NextResponse.json({ error: schedErr.message }, { status: 500 });
    }

    const scheduledTimeIST = targetDate.toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });

    // 7. Also dispatch high-priority push if student has a registered Expo push token
    try {
      const { data: devices } = await supabase
        .from("devices")
        .select("expo_push_token")
        .eq("student_id", student.id);
      const tokens = (devices || [])
        .map((d: any) => d.expo_push_token)
        .filter((t: string) => t && t.startsWith("ExponentPushToken["));
      if (tokens.length > 0) {
        const silentSyncMessages = tokens.map((to: string) => ({
          to,
          priority: "high",
          _contentAvailable: true,
          data: {
            type: "SYNC_ALARMS",
            doseId: scheduledDose.id,
            studentId: student.id,
          },
        }));
        const alertMessages = tokens.map((to: string) => ({
          to,
          title: "Test Alarm Scheduled",
          body: `${tabletLabel} scheduled for ${scheduledTimeIST}.`,
          sound: "chime_reminder",
          priority: "high",
          channelId: "kiet_medicine_reminders_v5",
          data: {
            type: "NEW_PRESCRIPTION",
            doseId: scheduledDose.id,
            studentId: student.id,
          },
        }));
        await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify([...silentSyncMessages, ...alertMessages]),
        });
      }
    } catch {}

    return NextResponse.json({
      success: true,
      message: `Alarm scheduled for ${student.name} (${student.roll_number}) at ${scheduledTimeIST}!`,
      dose: scheduledDose,
      student,
      scheduledTimeIST,
      minutesFromNow: Math.round((targetDate.getTime() - now.getTime()) / 60000),
    });
  } catch (error: any) {
    console.error("Test dose error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to schedule test dose" },
      { status: 500 }
    );
  }
}
