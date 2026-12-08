import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/pg";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const changes = Array.isArray(body?.changes) ? body.changes : [];
  const syncedIds: string[] = [];
  for (const f of changes) {
    await pool.query(
      `INSERT INTO farmers (id, full_name, locality, main_crops, farm_size_ha, survey_status, updated_at, is_deleted)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         full_name = EXCLUDED.full_name,
         locality = EXCLUDED.locality,
         main_crops = EXCLUDED.main_crops,
         farm_size_ha = EXCLUDED.farm_size_ha,
         survey_status = EXCLUDED.survey_status,
         updated_at = EXCLUDED.updated_at,
         is_deleted = EXCLUDED.is_deleted
       WHERE EXCLUDED.updated_at >= farmers.updated_at`,
      [
        String(f.id),
        String(f.fullName ?? ""),
        String(f.locality ?? ""),
        String(f.mainCrops ?? ""),
        Number(f.farmSizeHa ?? 0),
        f.surveyStatus === "completed" ? "completed" : "draft",
        f.updatedAt,
        Boolean(f.isDeleted),
      ],
    );
    syncedIds.push(String(f.id));
  }

  return NextResponse.json({ ok: true, count: changes.length });
}
