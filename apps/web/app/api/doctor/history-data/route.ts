import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PinAuthService } from "@/lib/auth/pin-service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const token = req.cookies.get("kiet_session")?.value;
    const payload = token ? PinAuthService.verifySessionToken(token) : null;
    if (!payload || !["doctor", "admin"].includes(payload.role)) {
      return NextResponse.json({ error: "Doctor session required" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const roll = searchParams.get("roll")?.trim().toUpperCase();
    const supabase = createAdminClient();

    if (roll) {
      const { data: student, error: stuErr } = await supabase
        .from("students")
        .select("id, roll_number, name, branch, year, allergies")
        .ilike("roll_number", roll)
        .maybeSingle();

      if (stuErr || !student) {
        return NextResponse.json({ error: "Student not found", student: null, history: [] }, { status: 404 });
      }

      const { data: visits } = await supabase
        .from("visits")
        .select("id, visit_date, problem_category, clinical_notes, status")
        .eq("student_id", student.id)
        .order("visit_date", { ascending: false })
        .limit(50);

      return NextResponse.json({
        student,
        history: visits || [],
      });
    }

    const { data: recentVisits } = await supabase
      .from("visits")
      .select("id, visit_date, problem_category, clinical_notes, status, students(roll_number, name, branch)")
      .order("visit_date", { ascending: false })
      .limit(30);

    return NextResponse.json({
      student: null,
      history: recentVisits || [],
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to load history data" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.cookies.get("kiet_session")?.value;
    const payload = token ? PinAuthService.verifySessionToken(token) : null;
    if (!payload || !["doctor", "admin"].includes(payload.role)) {
      return NextResponse.json({ error: "Doctor session required" }, { status: 401 });
    }

    const body = await req.json();
    const cleanRoll = String(body.roll_number || "").trim().toUpperCase();
    const problemCategory = String(body.problem_category || "").trim();
    const clinicalNotes = String(body.clinical_notes || "").trim();
    const visitDate = body.visit_date ? new Date(body.visit_date).toISOString() : new Date().toISOString();
    const outcome = body.outcome === "not_recovered" ? "not_recovered" : "recovered";
    const allergiesInput = typeof body.allergies === "string"
      ? body.allergies.split(",").map((s: string) => s.trim()).filter(Boolean)
      : null;

    if (!cleanRoll || !problemCategory) {
      return NextResponse.json(
        { error: "Roll number and Problem / Diagnosis are required." },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    const { data: student, error: stuErr } = await supabase
      .from("students")
      .select("id, roll_number, name, allergies")
      .ilike("roll_number", cleanRoll)
      .maybeSingle();

    if (stuErr || !student) {
      return NextResponse.json({ error: `Student "${cleanRoll}" not found.` }, { status: 404 });
    }

    if (allergiesInput !== null) {
      await supabase
        .from("students")
        .update({ allergies: allergiesInput, updated_at: new Date().toISOString() })
        .eq("id", student.id);
    }

    const { data: inserted, error: insertErr } = await supabase
      .from("visits")
      .insert({
        student_id: student.id,
        doctor_id: (payload as any).sub || (payload as any).id || null,
        visit_date: visitDate,
        problem_category: problemCategory,
        clinical_notes: clinicalNotes || "Past medical history entry",
        status: outcome,
      })
      .select("id, visit_date, problem_category, clinical_notes, status")
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      visit: inserted,
      student_name: student.name,
      roll_number: student.roll_number,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to save history data" }, { status: 500 });
  }
}
