import { NextRequest, NextResponse } from "next/server";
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
    const body = await req.json();
    const { action, student_id, roll_number, new_password, dose_id, status, notes, recovery_id, answer, meal_times } = body;

    const supabase = createAdminClient();

    if (action === "dose_status" && dose_id) {
      // Resolve student_id if missing
      let resolvedStudentId = student_id;
      if (!resolvedStudentId) {
        const { data: dose } = await supabase
          .from("dose_schedule")
          .select("student_id")
          .eq("id", dose_id)
          .maybeSingle();
        if (dose) resolvedStudentId = dose.student_id;
      }

      const adherenceResponse =
        status === "taken" ? "taken" : status === "taken_late" ? "taken_late" : "not_taken";

      // 1. Check if event exists already
      const { data: existingEvent } = await supabase
        .from("dose_events")
        .select("id")
        .eq("schedule_id", dose_id)
        .maybeSingle();

      let eventResult = null;
      if (existingEvent) {
        const { data, error } = await supabase
          .from("dose_events")
          .update({
            response: adherenceResponse,
            responded_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingEvent.id)
          .select()
          .single();

        if (error) {
          console.error("[DOSE EVENT UPDATE ERROR]", error);
          return NextResponse.json({ error: error.message }, { status: 500, headers: CORS_HEADERS });
        }
        eventResult = data;
      } else {
        const { data, error } = await supabase
          .from("dose_events")
          .insert({
            schedule_id: dose_id,
            student_id: resolvedStudentId,
            response: adherenceResponse,
            responded_at: new Date().toISOString(),
          })
          .select()
          .single();

        if (error) {
          console.error("[DOSE EVENT INSERT ERROR]", error);
          return NextResponse.json({ error: error.message }, { status: 500, headers: CORS_HEADERS });
        }
        eventResult = data;
      }

      // Check if all scheduled doses for this student are now confirmed/completed
      if (resolvedStudentId) {
        const { data: allStudentDoses } = await supabase
          .from("dose_schedule")
          .select("id, dose_events(id, response)")
          .eq("student_id", resolvedStudentId);

        const unconfirmed = (allStudentDoses || []).filter(
          (d: any) => !d.dose_events || d.dose_events.length === 0
        );

        if (allStudentDoses && allStudentDoses.length > 0 && unconfirmed.length === 0) {
          // All doses completed -> mark active visit as completed ("done")
          await supabase
            .from("visits")
            .update({ status: "completed", updated_at: new Date().toISOString() })
            .eq("student_id", resolvedStudentId)
            .eq("status", "active");
        }
      }

      return NextResponse.json(
        {
          success: true,
          status: adherenceResponse,
          event: eventResult,
        },
        { headers: CORS_HEADERS }
      );
    }

    if (action === "recovery_answer" && recovery_id && answer) {
      const { data, error } = await supabase
        .from("recovery_checks")
        .update({
          answer,
          answered_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", recovery_id)
        .select()
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500, headers: CORS_HEADERS });
      }

      return NextResponse.json({ success: true, recovery: data }, { headers: CORS_HEADERS });
    }

    if (action === "update_meal_times" && student_id && meal_times) {
      const { data, error } = await supabase
        .from("student_meal_times")
        .upsert(
          {
            student_id,
            breakfast: `${meal_times.breakfast}:00`,
            lunch: `${meal_times.lunch}:00`,
            dinner: `${meal_times.dinner}:00`,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "student_id" }
        )
        .select()
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500, headers: CORS_HEADERS });
      }

      return NextResponse.json({ success: true, meal_times: data }, { headers: CORS_HEADERS });
    }

    if (action === "change_password" && typeof new_password === "string" && new_password.length >= 6) {
      let query = supabase.from("students").select("id, roll_number, name, user_id, profile_id");
      if (student_id) {
        query = query.eq("id", student_id);
      } else if (roll_number) {
        query = query.ilike("roll_number", String(roll_number).trim().toUpperCase());
      } else {
        return NextResponse.json({ error: "Missing student_id or roll_number" }, { status: 400, headers: CORS_HEADERS });
      }

      const { data: stu } = await query.maybeSingle();
      if (!stu) {
        return NextResponse.json({ error: "Student not found" }, { status: 404, headers: CORS_HEADERS });
      }

      const authId = stu.user_id || stu.profile_id;
      const email = `${stu.roll_number.toLowerCase()}@students.kiet.local`;

      if (authId) {
        const { error: updErr } = await supabase.auth.admin.updateUserById(authId, {
          password: new_password,
          user_metadata: {
            role: "student",
            full_name: stu.name,
            roll_number: stu.roll_number,
            must_change_password: false,
            password_set: true,
          },
        });
        if (updErr) {
          return NextResponse.json({ error: updErr.message }, { status: 500, headers: CORS_HEADERS });
        }
      } else {
        const { data: created, error: createErr } = await supabase.auth.admin.createUser({
          email,
          password: new_password,
          email_confirm: true,
          user_metadata: {
            role: "student",
            full_name: stu.name,
            roll_number: stu.roll_number,
            must_change_password: false,
            password_set: true,
          },
        });
        if (createErr) {
          // If auth user already exists by email, update it
          const { data: listData } = await supabase.auth.admin.listUsers();
          const match = listData?.users?.find((u) => u.email?.toLowerCase() === email);
          if (!match) {
            return NextResponse.json({ error: createErr.message }, { status: 500, headers: CORS_HEADERS });
          }
          await supabase.auth.admin.updateUserById(match.id, {
            password: new_password,
            user_metadata: {
              ...match.user_metadata,
              must_change_password: false,
              password_set: true,
            },
          });
          await supabase.from("students").update({ user_id: match.id }).eq("id", stu.id);
        } else if (created?.user?.id) {
          await supabase.from("students").update({ user_id: created.user.id }).eq("id", stu.id);
        }
      }

      return NextResponse.json({ success: true }, { headers: CORS_HEADERS });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400, headers: CORS_HEADERS });
  } catch (err: any) {
    console.error("[STUDENT ACTION ERROR]", err);
    return NextResponse.json({ error: err?.message || "Internal error" }, { status: 500, headers: CORS_HEADERS });
  }
}
