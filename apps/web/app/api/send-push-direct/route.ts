import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const { student_id, student_ids, title, body, data } = await request.json();

    const targetIds: string[] = Array.isArray(student_ids)
      ? student_ids.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
      : typeof student_id === "string" && student_id.length > 0
      ? [student_id]
      : [];

    if (targetIds.length === 0 || !title || !body) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const supabaseAdmin = createAdminClient();

    // Fetch registered push tokens for one or many (40-50+) students in a single query
    const { data: devices, error: devErr } = await supabaseAdmin
      .from("devices")
      .select("expo_push_token")
      .in("student_id", targetIds);

    if (devErr) {
      return NextResponse.json({ error: devErr.message }, { status: 500 });
    }

    if (!devices || devices.length === 0) {
      return NextResponse.json({ success: true, count: 0, message: "No registered push tokens found" });
    }

    const tokens = Array.from(
      new Set(
        devices
          .map((d: any) => d.expo_push_token)
          .filter((t: string) => t && t.startsWith("ExponentPushToken["))
      )
    );

    if (tokens.length === 0) {
      return NextResponse.json({ success: true, count: 0, message: "No valid Expo push tokens found" });
    }

    // Batch messages into Expo Push API chunks of 100 so 50+ simultaneous alarms never fail
    const messages = tokens.map((to: string) => ({
      to,
      title,
      body,
      data: data || {},
      sound: "chime_reminder",
      priority: "high",
      channelId: "kiet_medicine_reminders_v4",
    }));

    const results: any[] = [];
    const CHUNK_SIZE = 100;
    for (let i = 0; i < messages.length; i += CHUNK_SIZE) {
      const chunk = messages.slice(i, i + CHUNK_SIZE);
      const expoRes = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(chunk),
      });
      const expoJson = await expoRes.json().catch(() => null);
      results.push(expoJson);
    }

    return NextResponse.json({ success: true, count: tokens.length, results });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Failed to dispatch push" }, { status: 500 });
  }
}
