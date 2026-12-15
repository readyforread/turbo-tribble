import { NextResponse } from "next/server";
import { db } from "@/db";
import { calibrators, comments, tunes } from "@/db/schema";
import { asc, eq, sql } from "drizzle-orm";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeededOnce();

    const rows = await db
      .select({
        id: calibrators.id,
        slug: calibrators.slug,
        fullName: calibrators.fullName,
        shortName: calibrators.shortName,
        city: calibrators.city,
        sinceYear: calibrators.sinceYear,
        specialties: calibrators.specialties,
        tools: calibrators.tools,
        responseHours: calibrators.responseHours,
        isVerified: calibrators.isVerified,
        accent: calibrators.accent,
        bio: calibrators.bio,
        tunesCount: sql<number>`count(distinct ${tunes.id})::int`,
        reviewsCount: sql<number>`0::int`,
        rating: sql<number>`0::float`,
      })
      .from(calibrators)
      .leftJoin(tunes, eq(tunes.calibratorId, calibrators.id))
      .groupBy(calibrators.id)
      .orderBy(asc(calibrators.fullName));

    const reviewStats = await db
      .select({
        calibratorId: tunes.calibratorId,
        count: sql<number>`count(*)::int`,
        avg: sql<number>`round(avg(${comments.rating})::numeric, 2)::float`,
      })
      .from(tunes)
      .innerJoin(comments, eq(comments.tuneId, tunes.id))
      .where(eq(comments.status, "published"))
      .groupBy(tunes.calibratorId);

    const statsMap = new Map(
      reviewStats
        .filter((r) => r.calibratorId !== null)
        .map((r) => [r.calibratorId as number, r])
    );

    return NextResponse.json({
      calibrators: rows.map((r) => {
        const stats = statsMap.get(r.id);
        return {
          ...r,
          reviewsCount: stats?.count ?? 0,
          rating: stats?.avg ?? 0,
        };
      }),
    });
  } catch (err) {
    console.error("GET /api/calibrators error:", err);
    return NextResponse.json(
      { error: "Не удалось загрузить калибровщиков" },
      { status: 500 }
    );
  }
}
