import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const roll = searchParams.get("roll_number")?.trim().toUpperCase();
    if (!roll) {
      return NextResponse.json(
        { success: false, error: "roll_number is required" },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const supabase = createAdminClient();
    const { data: student, error: sErr } = await supabase
      .from("students")
      .select("id, name, roll_number")
      .ilike("roll_number", roll)
      .maybeSingle();

    if (sErr || !student) {
      return NextResponse.json(
        { success: false, error: `Student ${roll} not found` },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    // Fetch active visits and upcoming scheduled doses
    const { data: visits } = await supabase
      .from("visits")
      .select(`
        id,
        problem_category,
        visit_medications (
          id,
          label,
          dose,
          meal_relation,
          medicines ( name ),
          dose_schedule (
            id,
            scheduled_at,
            slot,
            dose_events ( response )
          )
        )
      `)
      .eq("student_id", student.id)
      .eq("status", "active");

    const alarms: any[] = [];
    const cutoffMs = Date.now() - 5 * 60 * 1000;

    for (const v of visits || []) {
      for (const vm of (v as any).visit_medications || []) {
        const medObj = Array.isArray(vm.medicines) ? vm.medicines[0] : vm.medicines;
        const medName = vm.label || medObj?.name || "Medicine";
        for (const ds of vm.dose_schedule || []) {
          const ev = Array.isArray(ds.dose_events) ? ds.dose_events[0] : ds.dose_events;
          if (ev?.response) continue; // already answered
          const schedMs = new Date(ds.scheduled_at).getTime();
          if (schedMs >= cutoffMs) {
            alarms.push({
              id: ds.id,
              medicine_name: medName,
              dose: vm.dose || "1 tablet",
              meal_relation: vm.meal_relation || "after",
              scheduled_at: ds.scheduled_at,
              slot: ds.slot || "morning",
            });
          }
        }
      }
    }

    alarms.sort(
      (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()
    );

    return NextResponse.json(
      {
        success: true,
        student: { id: student.id, name: student.name, roll_number: student.roll_number },
        alarms,
      },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Server error" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const roll = typeof body.roll_number === "string" ? body.roll_number.trim().toUpperCase() : "";
    const token = typeof body.expo_push_token === "string" ? body.expo_push_token.trim() : "";
    const platform = typeof body.platform === "string" ? body.platform : "android";

    if (!roll || !token) {
      return NextResponse.json(
        { success: false, error: "roll_number and expo_push_token are required" },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const supabase = createAdminClient();
    const { data: student } = await supabase
      .from("students")
      .select("id")
      .ilike("roll_number", roll)
      .maybeSingle();

    if (!student) {
      return NextResponse.json(
        { success: false, error: `Student ${roll} not found` },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    const { error: devErr } = await supabase.from("devices").upsert(
      {
        student_id: student.id,
        expo_push_token: token,
        platform,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_id,expo_push_token" }
    );

    if (devErr) {
      return NextResponse.json(
        { success: false, error: devErr.message },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    return NextResponse.json({ success: true }, { status: 200, headers: CORS_HEADERS });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Server error" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
