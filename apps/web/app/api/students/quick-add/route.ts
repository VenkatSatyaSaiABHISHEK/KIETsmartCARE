import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateTemporaryPassword } from "@/lib/admin/service";
import { PinAuthService } from "@/lib/auth/pin-service";

export const dynamic = "force-dynamic";

async function getStudentStats(supabase: ReturnType<typeof createAdminClient>) {
  let { data, error } = await supabase
    .from("students")
    .select("id, residence_type, gender")
    .eq("status", "active");

  if (error && error.code === "42703") {
    const fallback = await supabase
      .from("students")
      .select("id, residence_type")
      .eq("status", "active");
    if (fallback.error) {
      const { count } = await supabase
        .from("students")
        .select("id", { count: "exact", head: true })
        .eq("status", "active");
      return { total: count || 0, hostlers: 0, dayScholars: count || 0, males: 0, females: 0 };
    }
    data = (fallback.data || []).map((r: any) => ({ ...r, gender: null }));
    error = null;
  }

  if (error) {
    const { count } = await supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("status", "active");
    return { total: count || 0, hostlers: 0, dayScholars: count || 0, males: 0, females: 0 };
  }

  const rows = data || [];
  let hostlers = 0;
  let males = 0;
  let females = 0;
  for (const r of rows) {
    if (r.residence_type === "hostler") hostlers++;
    const g = String((r as any).gender || "").trim().toLowerCase();
    if (g.startsWith("m")) males++;
    else if (g.startsWith("f")) females++;
  }
  const dayScholars = Math.max(0, rows.length - hostlers);
  return { total: rows.length, hostlers, dayScholars, males, females };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const wantsList = searchParams.get("list") === "1";

    const supabase = createAdminClient();
    const stats = await getStudentStats(supabase);

    if (!wantsList) {
      return NextResponse.json(stats);
    }

    // Security: require valid Admin PIN session cookie to view student records
    const sessionToken = req.cookies.get("kiet_session")?.value;
    const payload = sessionToken ? PinAuthService.verifySessionToken(sessionToken) : null;
    if (!payload || payload.role !== "admin") {
      return NextResponse.json(
        { error: "Admin PIN required to view student data." },
        { status: 401 }
      );
    }

    let { data: students, error } = await supabase
      .from("students")
      .select("id, roll_number, name, branch, year, residence_type, room_number, phone, gender, email, created_at")
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(2000);

    if (error && error.code === "42703") {
      // Fallback if gender / email / residence_type / room_number columns are not yet present
      const fallback = await supabase
        .from("students")
        .select("id, roll_number, name, branch, year, phone, created_at")
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(2000);
      students = (fallback.data || []).map((s: any) => ({
        ...s,
        residence_type: null,
        room_number: null,
        gender: null,
        email: null,
      }));
      error = fallback.error;
    }

    if (error) {
      return NextResponse.json({ ...stats, students: [], error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ...stats, students: students || [] });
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
  branch?: string;
  year?: number;
  residence_type?: "day_scholar" | "hostler";
  room_number?: string;
  phone?: string;
  gender?: string;
  email?: string;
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

    // Pre-check mode: inspect duplicates without modifying anything
    if (body.mode === "check") {
      const uniqueRolls = Array.from(
        new Set(
          list
            .map((item) => (item.roll_number || "").trim().toUpperCase())
            .filter(Boolean)
        )
      );
      const { data: existingRows } = await supabase
        .from("students")
        .select("roll_number")
        .in("roll_number", uniqueRolls);

      const existingSet = new Set(
        (existingRows || []).map((r: any) => String(r.roll_number || "").toUpperCase())
      );
      const existingRolls = uniqueRolls.filter((r) => existingSet.has(r));
      return NextResponse.json({
        check: true,
        totalInFile: uniqueRolls.length,
        existingCount: existingRolls.length,
        newCount: Math.max(0, uniqueRolls.length - existingRolls.length),
        existingRolls,
      });
    }

    const duplicateMode: "add_only_new" | "upsert_all" =
      body.duplicateMode === "upsert_all" ? "upsert_all" : "add_only_new";

    let addedCount = 0;
    let updatedCount = 0;
    const skippedRolls: string[] = [];
    const errors: string[] = [];

    for (const item of list) {
      const name = (item.name || "").trim();
      const cleanRoll = (item.roll_number || "").trim().toUpperCase();
      const rawBranch = (item.branch || "").trim().toUpperCase();
      const branch = rawBranch === "AID" ? "AIDS" : rawBranch;
      const year = Number(item.year) || 1;
      const residenceType = item.residence_type === "hostler" ? "hostler" : "day_scholar";
      const roomNumber = residenceType === "hostler" ? (item.room_number || "").trim() || null : null;
      const cleanPhoneDigits = (item.phone || "").toString().replace(/\D/g, "");
      const phone =
        cleanPhoneDigits.length === 12 && cleanPhoneDigits.startsWith("91")
          ? cleanPhoneDigits.slice(2)
          : cleanPhoneDigits.length === 10
          ? cleanPhoneDigits
          : (item.phone || "").trim() || null;
      const rawGender = (item.gender || "").trim();
      const gender = rawGender || null;
      const rawEmail = (item.email || "").trim().toLowerCase();
      const email = rawEmail || null;

      if (!name || !cleanRoll) {
        errors.push(`Missing name or roll number for "${cleanRoll || name || "row"}"`);
        continue;
      }

      const { data: existing } = await supabase
        .from("students")
        .select("id")
        .ilike("roll_number", cleanRoll)
        .maybeSingle();

      if (existing) {
        if (duplicateMode === "add_only_new") {
          skippedRolls.push(cleanRoll);
          continue;
        }
        // Update existing student fields without deleting or overwriting with empty values
        const updatePayload: Record<string, any> = {
          name,
          year: Math.min(4, Math.max(1, year)),
          residence_type: residenceType,
          room_number: roomNumber,
          updated_at: new Date().toISOString(),
        };
        if (branch) updatePayload.branch = branch;
        if (phone) updatePayload.phone = phone;
        if (gender) updatePayload.gender = gender;
        if (email) updatePayload.email = email;

        const { error: updErr } = await supabase
          .from("students")
          .update(updatePayload)
          .eq("id", existing.id);

        if (updErr) {
          errors.push(`${cleanRoll}: ${updErr.message}`);
        } else {
          updatedCount++;
        }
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
        const { data: linkData } = await supabase.auth.admin.generateLink({
          type: "magiclink",
          email: cleanEmail,
        });
        if (linkData?.user?.id) {
          authUserId = linkData.user.id;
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
          phone,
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
          phone,
          gender,
          email,
          residence_type: residenceType,
          room_number: roomNumber,
          allergies: [],
          status: "active",
        })
        .select("id")
        .single();

      if (insertErr && insertErr.code === "42703") {
        // Fallback if email / gender / residence_type / room_number columns are absent
        const res = await supabase
          .from("students")
          .insert({
            profile_id: authUserId,
            roll_number: cleanRoll,
            name,
            branch,
            year: Math.min(4, Math.max(1, year)),
            phone,
            residence_type: residenceType,
            room_number: roomNumber,
            allergies: [],
            status: "active",
          })
          .select("id")
          .single();

        if (res.error && res.error.code === "42703") {
          const basicRes = await supabase
            .from("students")
            .insert({
              profile_id: authUserId,
              roll_number: cleanRoll,
              name,
              branch,
              year: Math.min(4, Math.max(1, year)),
              phone,
              allergies: [],
              status: "active",
            })
            .select("id")
            .single();
          insertedStudent = basicRes.data;
          insertErr = basicRes.error;
        } else {
          insertedStudent = res.data;
          insertErr = res.error;
        }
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
      success: addedCount > 0 || updatedCount > 0,
      addedCount,
      updatedCount,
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
