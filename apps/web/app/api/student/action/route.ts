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
    const { action, student_id, roll_number, new_password, dose_id, dose_ids, status, notes, recovery_id, answer, meal_times } = body;

    const supabase = createAdminClient();

    const targetDoseIds: string[] = Array.isArray(dose_ids)
      ? dose_ids.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
      : typeof dose_id === "string" && dose_id.length > 0
      ? [dose_id]
      : [];

    if (action === "dose_status" && targetDoseIds.length > 0) {
      const adherenceResponse =
        status === "taken" ? "taken" : status === "taken_late" ? "taken_late" : "not_taken";
      const nowIso = new Date().toISOString();

      let lastEventResult: any = null;
      const affectedVisitIds = new Set<string>();
      let resolvedStudentId = student_id;

      // Process all target doses (supports single dose or grouped multi-tablet tap)
      for (const targetId of targetDoseIds) {
        let itemStudentId = resolvedStudentId;
        const { data: doseMeta } = await supabase
          .from("dose_schedule")
          .select("student_id, visit_medications ( visit_id )")
          .eq("id", targetId)
          .maybeSingle();

        if (doseMeta) {
          if (!itemStudentId) itemStudentId = doseMeta.student_id;
          if (!resolvedStudentId) resolvedStudentId = doseMeta.student_id;
          const vId = (doseMeta.visit_medications as any)?.visit_id;
          if (vId) affectedVisitIds.add(vId);
        }

        const { data: existingEvent } = await supabase
          .from("dose_events")
          .select("id")
          .eq("schedule_id", targetId)
          .maybeSingle();

        if (existingEvent) {
          const { data, error } = await supabase
            .from("dose_events")
            .update({
              response: adherenceResponse,
              responded_at: nowIso,
              updated_at: nowIso,
            })
            .eq("id", existingEvent.id)
            .select()
            .single();

          if (error) {
            console.error("[DOSE EVENT UPDATE ERROR]", error);
            return NextResponse.json({ error: error.message }, { status: 500, headers: CORS_HEADERS });
          }
          lastEventResult = data;
        } else {
          const { data, error } = await supabase
            .from("dose_events")
            .insert({
              schedule_id: targetId,
              student_id: itemStudentId,
              response: adherenceResponse,
              responded_at: nowIso,
            })
            .select()
            .single();

          if (error) {
            // Race-safe fallback if two simultaneous requests inserted for the same schedule_id
            if (error.code === "23505") {
              const { data: retryData, error: retryErr } = await supabase
                .from("dose_events")
                .update({
                  response: adherenceResponse,
                  responded_at: nowIso,
                  updated_at: nowIso,
                })
                .eq("schedule_id", targetId)
                .select()
                .single();
              if (retryErr) {
                return NextResponse.json({ error: retryErr.message }, { status: 500, headers: CORS_HEADERS });
              }
              lastEventResult = retryData;
            } else {
              console.error("[DOSE EVENT INSERT ERROR]", error);
              return NextResponse.json({ error: error.message }, { status: 500, headers: CORS_HEADERS });
            }
          } else {
            lastEventResult = data;
          }
        }
      }

      // Check completion per affected visit (non-fatal if visits table has immutability trigger)
      for (const vId of affectedVisitIds) {
        try {
          const { data: vms } = await supabase
            .from("visit_medications")
            .select("id")
            .eq("visit_id", vId);
          const vmIds = (vms || []).map((vm: any) => vm.id);
          if (vmIds.length > 0) {
            const { data: visitDoses } = await supabase
              .from("dose_schedule")
              .select("id, dose_events(id)")
              .in("visit_medication_id", vmIds);
            const unconfirmed = (visitDoses || []).filter(
              (d: any) => !d.dose_events || d.dose_events.length === 0
            );
            if (visitDoses && visitDoses.length > 0 && unconfirmed.length === 0) {
              await supabase
                .from("visits")
                .update({ status: "recovered", updated_at: nowIso })
                .eq("id", vId)
                .eq("status", "active");
            }
          }
        } catch {}
      }

      return NextResponse.json(
        {
          success: true,
          status: adherenceResponse,
          event: lastEventResult,
          processed_count: targetDoseIds.length,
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
      let query = supabase.from("students").select("id, roll_number, name, profile_id");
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

      const authId = stu.profile_id;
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
