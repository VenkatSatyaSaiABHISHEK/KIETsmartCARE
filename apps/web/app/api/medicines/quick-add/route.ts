import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("medicines")
      .select("id, name, default_form, active, created_at")
      .eq("active", true)
      .order("name", { ascending: true });

    if (error) {
      return NextResponse.json(
        { total: 0, medicines: [], error: error.message },
        { status: 500 }
      );
    }

    const medicines = data || [];
    return NextResponse.json({
      total: medicines.length,
      medicines,
    });
  } catch (err: any) {
    return NextResponse.json(
      { total: 0, medicines: [], error: err?.message || "Failed to load medicines" },
      { status: 500 }
    );
  }
}

interface QuickMedicineInput {
  name: string;
  default_form?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawList: QuickMedicineInput[] = Array.isArray(body.medicines)
      ? body.medicines
      : body.name
      ? [{ name: body.name, default_form: body.default_form }]
      : [];

    if (rawList.length === 0) {
      return NextResponse.json(
        { error: "No medicines provided." },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // Fetch existing medicine names for case-insensitive deduplication
    const { data: existingRows, error: fetchErr } = await supabase
      .from("medicines")
      .select("id, name, default_form, active");

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }

    const existingMap = new Map<string, { id: string; name: string }>();
    for (const row of existingRows || []) {
      if (row.name) {
        existingMap.set(row.name.trim().toLowerCase(), row);
      }
    }

    const toInsert: Array<{ name: string; default_form: string; active: boolean }> = [];
    const seenInBatch = new Set<string>();
    const skippedNames: string[] = [];

    for (const item of rawList) {
      const cleanName = (item.name || "").trim().replace(/\s+/g, " ");
      if (!cleanName) continue;

      const key = cleanName.toLowerCase();
      if (existingMap.has(key) || seenInBatch.has(key)) {
        skippedNames.push(cleanName);
        continue;
      }

      seenInBatch.add(key);
      const cleanForm = (item.default_form || "tablet").trim().toLowerCase() || "tablet";
      toInsert.push({
        name: cleanName,
        default_form: cleanForm,
        active: true,
      });
    }

    let insertedRows: Array<{ id: string; name: string; default_form: string; active: boolean; created_at?: string }> = [];
    if (toInsert.length > 0) {
      // Insert in chunks of 500 to handle large Excel sheets smoothly
      const chunkSize = 500;
      for (let i = 0; i < toInsert.length; i += chunkSize) {
        const chunk = toInsert.slice(i, i + chunkSize);
        const { data: inserted, error: insertErr } = await supabase
          .from("medicines")
          .insert(chunk)
          .select("id, name, default_form, active, created_at");

        if (insertErr) {
          return NextResponse.json(
            { error: `Database insert error: ${insertErr.message}` },
            { status: 500 }
          );
        }
        if (inserted) {
          insertedRows = insertedRows.concat(inserted);
        }
      }
    }

    const { data: allMedicines } = await supabase
      .from("medicines")
      .select("id, name, default_form, active, created_at")
      .eq("active", true)
      .order("name", { ascending: true });

    return NextResponse.json({
      success: true,
      uploadedCount: insertedRows.length,
      skippedCount: skippedNames.length,
      totalInDatabase: (allMedicines || []).length,
      uploadedMedicines: insertedRows,
      skippedNames,
      medicines: allMedicines || [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to upload medicines" },
      { status: 500 }
    );
  }
}
