import { NextResponse } from "next/server";
import { db } from "@/db";
import { calibrators, comments, tunes } from "@/db/schema";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { fetchTuneDTOs } from "@/lib/queries-server";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureSeededOnce();
    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Неверный профиль" }, { status: 400 });
    }
    const calibratorId = Number(id);

    const [profile] = await db
      .select()
      .from(calibrators)
      .where(eq(calibrators.id, calibratorId))
      .limit(1);

    if (!profile) {
      return NextResponse.json({ error: "Калибровщик не найден" }, { status: 404 });
    }

    const [items, tuneStats] = await Promise.all([
      fetchTuneDTOs({ where: [eq(tunes.calibratorId, calibratorId)], limit: 12 }),
      db
        .select({
          tunesCount: sql<number>`count(*)::int`,
          stocksCount: sql<number>`count(distinct ${tunes.stockId})::int`,
          minPrice: sql<number>`coalesce(min(${tunes.priceRub}), 0)::int`,
        })
        .from(tunes)
        .where(eq(tunes.calibratorId, calibratorId)),
    ]);

    // All reviews on files authored by this calibrator.
    const [reviewStats] = await db
      .select({
        count: sql<number>`count(*)::int`,
        avg: sql<number>`round(coalesce(avg(${comments.rating}), 0)::numeric, 2)::float`,
      })
      .from(comments)
      .innerJoin(tunes, eq(comments.tuneId, tunes.id))
      .where(and(eq(tunes.calibratorId, calibratorId), eq(comments.status, "published")));

    const totalCount = reviewStats.count;
    const combinedAvg = reviewStats.avg;

    return NextResponse.json({
      calibrator: profile,
      tunes: items,
      stats: {
        tunesCount: tuneStats[0].tunesCount,
        stocksCount: tuneStats[0].stocksCount,
        minPrice: tuneStats[0].minPrice,
        reviewsCount: totalCount,
        rating: combinedAvg,
      },
    });
  } catch (err) {
    console.error("GET /api/calibrators/[id] error:", err);
    return NextResponse.json({ error: "Ошибка загрузки профиля" }, { status: 500 });
  }
}
