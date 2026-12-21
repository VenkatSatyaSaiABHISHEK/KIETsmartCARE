import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const roll = typeof body.roll_number === "string" ? body.roll_number.trim().toUpperCase() : "";
    const studentId = typeof body.student_id === "string" ? body.student_id.trim() : "";

    if (!roll && !studentId) {
      return NextResponse.json(
        { success: false, error: "Roll number or student ID is required." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const supabase = createAdminClient();

    let query = supabase.from("students").select("id, roll_number, profile_id, name");
    if (studentId) {
      query = query.eq("id", studentId);
    } else {
      query = query.ilike("roll_number", roll);
    }

    const { data: student, error: findErr } = await query.maybeSingle();
    if (findErr || !student) {
      return NextResponse.json(
        { success: false, error: "Student account not found." },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    // 1. Delete scheduled future dose notifications & meal preferences
    await supabase.from("student_meal_times").delete().eq("student_id", student.id);
    await supabase.from("consent_records").delete().eq("student_id", student.id);

    // 2. Deactivate / anonymize student record so clinical audit integrity is preserved
    const deletedTag = `DELETED_${student.roll_number}_${Date.now()}`;
    await supabase
      .from("students")
      .update({
        status: "inactive",
        expo_push_token: null,
        phone: null,
        room_number: null,
        name: "Deleted Student",
        roll_number: deletedTag,
        updated_at: new Date().toISOString(),
      })
      .eq("id", student.id);

    // 3. Delete Supabase Auth user if linked
    if (student.profile_id) {
      await supabase.auth.admin.deleteUser(student.profile_id).catch(() => {});
      await supabase.from("profiles").delete().eq("id", student.profile_id);
    }

    return NextResponse.json(
      {
        success: true,
        message: "Your student account and personal profile data have been deleted.",
      },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to delete account." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
