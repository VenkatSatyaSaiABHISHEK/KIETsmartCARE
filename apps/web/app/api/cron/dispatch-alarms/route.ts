import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchPushMessages, PushPayload } from "@/lib/push/fcm";

export const dynamic = "force-dynamic";

async function dispatchDueAlarms(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const supabase = createAdminClient();
    const now = Date.now();
    const windowStart = new Date(now - 90 * 1000).toISOString();
    const windowEnd = new Date(now + 15 * 1000).toISOString();

    const { data: dueDoses, error: dueErr } = await supabase
      .from("dose_schedule")
      .select(`
        id,
        student_id,
        scheduled_at,
        tablets,
        group_key,
        visit_medications ( label, dose ),
        dose_events ( id )
      `)
      .gte("scheduled_at", windowStart)
      .lte("scheduled_at", windowEnd);

    if (dueErr) {
      return NextResponse.json({ error: dueErr.message }, { status: 500 });
    }

    const unanswered = (dueDoses || []).filter(
      (d: any) => !d.dose_events || d.dose_events.length === 0
    );

    if (unanswered.length === 0) {
      return NextResponse.json({ success: true, dispatched: 0, message: "No due alarms" });
    }

    const doseIds = unanswered.map((d: any) => d.id);
    const { data: alreadySent } = await supabase
      .from("audit_logs")
      .select("record_id")
      .eq("table_name", "dose_schedule")
      .eq("action", "PUSH_SENT")
      .in("record_id", doseIds);

    const sentSet = new Set((alreadySent || []).map((r: any) => r.record_id));
    const pendingDoses = unanswered.filter((d: any) => !sentSet.has(d.id));

    if (pendingDoses.length === 0) {
      return NextResponse.json({ success: true, dispatched: 0, message: "All due alarms already sent" });
    }

    const studentIds = Array.from(new Set(pendingDoses.map((d: any) => d.student_id)));
    const { data: devices } = await supabase
      .from("devices")
      .select("student_id, expo_push_token, updated_at")
      .in("student_id", studentIds)
      .order("updated_at", { ascending: false });

    // Pick only the latest active token per student (prefer native FCM token over legacy Expo token)
    const tokensByStudent = new Map<string, string[]>();
    for (const dev of devices || []) {
      const token = dev.expo_push_token;
      if (typeof token !== "string" || token.length <= 10) continue;
      const existing = tokensByStudent.get(dev.student_id);
      if (!existing) {
        tokensByStudent.set(dev.student_id, [token]);
      } else if (existing[0].startsWith("ExponentPushToken[") && !token.startsWith("ExponentPushToken[")) {
        tokensByStudent.set(dev.student_id, [token]);
      }
    }

    const dosesByStudent = new Map<string, any[]>();
    for (const d of pendingDoses) {
      const list = dosesByStudent.get(d.student_id) || [];
      list.push(d);
      dosesByStudent.set(d.student_id, list);
    }

    const messages: PushPayload[] = [];
    const dispatchedDoseIds: string[] = [];

    for (const [studentId, studentDoses] of dosesByStudent.entries()) {
      const tokens = tokensByStudent.get(studentId) || [];
      if (tokens.length === 0) continue;

      const medNames = studentDoses
        .map((d: any) => d.visit_medications?.label || d.group_key || "Medicine")
        .filter(Boolean)
        .join(", ");
      const idsCsv = studentDoses.map((d: any) => d.id).join(",");

      for (const to of tokens) {
        const title = "💊 Medicine Time!";
        const body = `Hello! It is your tablet time (${medNames}). Swipe or tap Taken.`;
        messages.push({
          to,
          title,
          body,
          sound: "chime_reminder",
          channelId: "kiet_medicine_reminders_v5",
          dataOnly: !to.startsWith("ExponentPushToken["),
          data: {
            type: "PRIMARY_REMINDER",
            title,
            body,
            doseId: String(studentDoses[0].id),
            doseIds: idsCsv,
            studentId: String(studentId),
          },
        });
      }

      for (const d of studentDoses) {
        dispatchedDoseIds.push(d.id);
      }
    }

    let pushResult = { fcmSent: 0, expoSent: 0, errors: [] as string[] };
    if (messages.length > 0) {
      pushResult = await dispatchPushMessages(messages);

      await supabase.from("audit_logs").insert(
        dispatchedDoseIds.map((id) => ({
          action: "PUSH_SENT",
          table_name: "dose_schedule",
          record_id: id,
          metadata: { source: "cron_dispatch_alarms", pushResult },
        }))
      );
    }

    return NextResponse.json({
      success: true,
      dispatched: dispatchedDoseIds.length,
      pushMessages: messages.length,
      pushResult,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to dispatch due alarms" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return dispatchDueAlarms(req);
}

export async function POST(req: NextRequest) {
  return dispatchDueAlarms(req);
}
