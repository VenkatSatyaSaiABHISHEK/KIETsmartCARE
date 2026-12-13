import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateTemporaryPassword } from "@/lib/admin/service";

export const dynamic = "force-dynamic";

async function getStudentStats(supabase: ReturnType<typeof createAdminClient>) {
  const { data, error } = await supabase
    .from("students")
    .select("id, residence_type")
    .eq("status", "active");

  if (error) {
    // Safe fallback if residence_type column is not present
    const { count } = await supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("status", "active");
    return { total: count || 0, hostlers: 0, dayScholars: count || 0 };
  }

  const rows = data || [];
  let hostlers = 0;
  for (const r of rows) {
    if (r.residence_type === "hostler") hostlers++;
  }
  const dayScholars = Math.max(0, rows.length - hostlers);
  return { total: rows.length, hostlers, dayScholars };
}

export async function GET() {
  try {
    const supabase = createAdminClient();
    const stats = await getStudentStats(supabase);
    return NextResponse.json(stats);
  } catch (err: any) {
    return NextResponse.json(
      { total: 0, hostlers: 0, dayScholars: 0, error: err?.message },
      { status: 500 }
    );
  }
}

interface QuickStudentInput {
  name: string;
  roll_number: string;
  branch: string;
  year: number;
  residence_type?: "day_scholar" | "hostler";
  room_number?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const list: QuickStudentInput[] = Array.isArray(body.students)
      ? body.students
      : body.roll_number
      ? [body]
      : [];

    if (list.length === 0) {
      return NextResponse.json({ error: "No students provided." }, { status: 400 });
    }

    const supabase = createAdminClient();
    let addedCount = 0;
    const skippedRolls: string[] = [];
    const errors: string[] = [];

    for (const item of list) {
      const name = (item.name || "").trim();
      const cleanRoll = (item.roll_number || "").trim().toUpperCase();
      const branch = (item.branch || "").trim().toUpperCase();
      const year = Number(item.year) || 1;
      const residenceType = item.residence_type === "hostler" ? "hostler" : "day_scholar";
      const roomNumber = residenceType === "hostler" ? (item.room_number || "").trim() || null : null;

      if (!name || !cleanRoll || !branch) {
        errors.push(`Missing name, roll number, or branch for "${cleanRoll || name || "row"}"`);
        continue;
      }

      const { data: existing } = await supabase
        .from("students")
        .select("id")
        .ilike("roll_number", cleanRoll)
        .maybeSingle();

      if (existing) {
        skippedRolls.push(cleanRoll);
        continue;
      }

      const cleanEmail = `${cleanRoll.toLowerCase()}@students.kiet.local`;
      const tempPassword = generateTemporaryPassword("Stu");

      let authUserId: string;
      const { data: authUser, error: authErr } = await supabase.auth.admin.createUser({
        email: cleanEmail,
        password: tempPassword,
        email_confirm: true,
        user_metadata: {
          role: "student",
          full_name: name,
          roll_number: cleanRoll,
        },
      });

      if (authErr) {
        const { data: userList } = await supabase.auth.admin.listUsers();
        const match = userList?.users?.find((u) => u.email === cleanEmail);
        if (match) {
          authUserId = match.id;
        } else {
          errors.push(`${cleanRoll}: ${authErr.message}`);
          continue;
        }
      } else {
        authUserId = authUser.user.id;
      }

      await supabase.from("profiles").upsert(
        {
          id: authUserId,
          role: "student",
          full_name: name,
          status: "active",
        },
        { onConflict: "id" }
      );

      let { data: insertedStudent, error: insertErr } = await supabase
        .from("students")
        .insert({
          profile_id: authUserId,
          roll_number: cleanRoll,
          name,
          branch,
          year: Math.min(4, Math.max(1, year)),
          residence_type: residenceType,
          room_number: roomNumber,
          allergies: [],
          status: "active",
        })
        .select("id")
        .single();

      if (insertErr && insertErr.code === "42703") {
        // Fallback if residence_type/room_number columns are absent
        const res = await supabase
          .from("students")
          .insert({
            profile_id: authUserId,
            roll_number: cleanRoll,
            name,
            branch,
            year: Math.min(4, Math.max(1, year)),
            allergies: [],
            status: "active",
          })
          .select("id")
          .single();
        insertedStudent = res.data;
        insertErr = res.error;
      }

      if (insertErr || !insertedStudent) {
        errors.push(`${cleanRoll}: ${insertErr?.message || "Insert failed"}`);
        continue;
      }

      await supabase.from("student_meal_times").upsert(
        {
          student_id: insertedStudent.id,
          breakfast: "08:00:00",
          lunch: "13:00:00",
          dinner: "20:00:00",
        },
        { onConflict: "student_id" }
      );

      addedCount++;
    }

    const stats = await getStudentStats(supabase);
    return NextResponse.json({
      success: addedCount > 0,
      addedCount,
      skippedRolls,
      errors,
      stats,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to add students" },
      { status: 500 }
    );
  }
}
