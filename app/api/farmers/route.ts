import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/pg";

export async function GET(req: NextRequest) {
  const since = req.nextUrl.searchParams.get("since");

  const result = since
    ? await pool.query(
        `SELECT id, full_name, locality, main_crops, farm_size_ha, survey_status, updated_at, is_deleted
         FROM farmers WHERE updated_at > $1 ORDER BY updated_at ASC`,
        [since]
      )
    : await pool.query(
        `SELECT id, full_name, locality, main_crops, farm_size_ha, survey_status, updated_at, is_deleted
         FROM farmers ORDER BY updated_at ASC`
      );

  const farmers = result.rows.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    locality: r.locality,
    mainCrops: r.main_crops,
    farmSizeHa: Number(r.farm_size_ha),
    surveyStatus: r.survey_status,
    updatedAt: new Date(r.updated_at).toISOString(),
    isDeleted: r.is_deleted,
  }));

  return NextResponse.json({
    farmers,
    serverTime: new Date().toISOString(),
  });
}