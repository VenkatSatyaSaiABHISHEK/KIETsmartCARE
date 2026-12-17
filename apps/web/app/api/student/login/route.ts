import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { roll_number, password } = body;

    const cleanRoll = typeof roll_number === "string" ? roll_number.trim().toUpperCase() : "";
    if (!cleanRoll) {
      return NextResponse.json(
        { success: false, error: "Please enter your student Roll Number." },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const supabase = createAdminClient();

    // Query student by roll number (normalized uppercase)
    const { data: student, error: studentErr } = await supabase
      .from("students")
      .select(`
        id,
        roll_number,
        name,
        branch,
        year,
        phone,
        room_number,
        residence_type,
        allergies,
        emergency_contact,
        photo_path,
        status,
        user_id,
        profile_id,
        student_meal_times ( breakfast, lunch, dinner )
      `)
      .ilike("roll_number", cleanRoll)
      .maybeSingle();

    if (studentErr) {
      console.error("[STUDENT LOGIN ERROR]", studentErr);
      return NextResponse.json(
        { success: false, error: "Database error querying student directory." },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    if (!student) {
      return NextResponse.json(
        {
          success: false,
          error: `Roll number "${cleanRoll}" was not found in the student directory. Please check your roll number.`,
        },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    if (student.status === "inactive" || student.status === "suspended") {
      return NextResponse.json(
        { success: false, error: "Your student health account is inactive. Please contact the campus clinic." },
        { status: 403, headers: CORS_HEADERS }
      );
    }

    // Check if student already set a custom password in Supabase Auth
    const enteredPass = typeof password === "string" ? password.trim() : "";
    const authId = (student as any).user_id || student.profile_id;
    let passwordAlreadySet = false;
    let authEmail = `${cleanRoll.toLowerCase()}@students.kiet.local`;

    if (authId) {
      const { data: authData } = await supabase.auth.admin.getUserById(authId).catch(() => ({ data: null }));
      const meta = authData?.user?.user_metadata || {};
      if (authData?.user?.email) {
        authEmail = authData.user.email;
      }
      if (meta.password_set === true || meta.must_change_password === false) {
        passwordAlreadySet = true;
      }
    }

    let isFirstLogin = false;
    if (passwordAlreadySet) {
      // Verify the student's custom password against Supabase Auth
      const anonClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      );
      const { error: signInErr } = await anonClient.auth.signInWithPassword({
        email: authEmail,
        password: enteredPass,
      });
      if (signInErr) {
        return NextResponse.json(
          { success: false, error: "Incorrect password. Please enter the password you created." },
          { status: 401, headers: CORS_HEADERS }
        );
      }
      isFirstLogin = false;
    } else {
      isFirstLogin =
        enteredPass.toUpperCase() === cleanRoll ||
        enteredPass === "kiet123" ||
        enteredPass === "welcome";
    }

    const mealTimesData = (student as any).student_meal_times;
    const mealTimes = {
      breakfast: mealTimesData?.breakfast ? mealTimesData.breakfast.slice(0, 5) : "08:00",
      lunch: mealTimesData?.lunch ? mealTimesData.lunch.slice(0, 5) : "13:00",
      dinner: mealTimesData?.dinner ? mealTimesData.dinner.slice(0, 5) : "20:00",
    };

    // Even if the student has logged in before, logging into a new mobile requires system authorization check
    const session = {
      user_id: student.id,
      roll_number: student.roll_number,
      full_name: student.name,
      email: `${cleanRoll.toLowerCase()}@kiet.edu`,
      is_first_login: isFirstLogin,
      has_consented: true,
      has_completed_setup: false, // New mobile device requires system & permissions analyzer
    };

    return NextResponse.json(
      {
        success: true,
        student: {
          id: student.id,
          roll_number: student.roll_number,
          full_name: student.name,
          department: student.branch || "General",
          year: student.year || 1,
          phone: student.phone,
          allergies: student.allergies || [],
          emergency_contact: student.emergency_contact,
          meal_times: mealTimes,
        },
        session,
      },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    console.error("[STUDENT LOGIN EXCEPTION]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
