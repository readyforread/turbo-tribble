import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { comments, orders } from "@/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { resolveRequestUser } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  tuneId: z.coerce.number().int().positive(),
  rating: z.coerce.number().int().min(1).max(5),
  body: z.string().trim().min(12, "Слишком короткий отзыв").max(1200),
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tuneIdRaw = searchParams.get("tuneId");
    const user = await resolveRequestUser(request).catch(() => null);

    if (!tuneIdRaw || !/^\d+$/.test(tuneIdRaw)) {
      return NextResponse.json({ error: "Не указан объект отзыва" }, { status: 400 });
    }

    const tuneId = Number(tuneIdRaw);
    const filters = [eq(comments.status, "published"), eq(comments.tuneId, tuneId)];

    const rows = await db
      .select({
        id: comments.id,
        userId: comments.userId,
        authorName: comments.authorName,
        authorContact: comments.authorContact,
        rating: comments.rating,
        body: comments.body,
        isVerifiedPurchase: comments.isVerifiedPurchase,
        helpfulCount: comments.helpfulCount,
        createdAt: comments.createdAt,
      })
      .from(comments)
      .where(and(...filters))
      .orderBy(desc(comments.createdAt))
      .limit(60);

    const [summary] = await db
      .select({
        count: sql<number>`count(*)::int`,
        avg: sql<number>`round(coalesce(avg(${comments.rating}), 0)::numeric, 2)::float`,
        five: sql<number>`count(*) filter (where ${comments.rating} = 5)::int`,
        four: sql<number>`count(*) filter (where ${comments.rating} = 4)::int`,
        three: sql<number>`count(*) filter (where ${comments.rating} = 3)::int`,
        two: sql<number>`count(*) filter (where ${comments.rating} = 2)::int`,
        one: sql<number>`count(*) filter (where ${comments.rating} = 1)::int`,
      })
      .from(comments)
      .where(and(...filters));

    let canReview = false;
    let alreadyReviewed = false;

    if (user) {
      const [purchase] = await db
        .select({ id: orders.id })
        .from(orders)
        .where(
          and(
            eq(orders.userId, user.id),
            eq(orders.tuneId, tuneId),
            eq(orders.status, "paid")
          )
        )
        .limit(1);
      canReview = Boolean(purchase);
      alreadyReviewed = rows.some((r) => r.userId === user.id);
    }

    return NextResponse.json({
      comments: rows.map((r) => ({
        ...r,
        isOwn: Boolean(user && r.userId === user.id),
        createdAt: r.createdAt.toISOString(),
      })),
      summary,
      canReview,
      alreadyReviewed,
    });
  } catch (err) {
    console.error("GET /api/comments error:", err);
    return NextResponse.json({ error: "Не удалось загрузить комментарии" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await resolveRequestUser(request);
    const body = await request.json().catch(() => ({}));
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Проверьте текст отзыва" },
        { status: 400 }
      );
    }
    const { tuneId, rating, body: text } = parsed.data;

    // Only buyers of the corresponding file leave a verified review.
    const [purchase] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.userId, user.id),
          eq(orders.tuneId, tuneId),
          eq(orders.status, "paid")
        )
      )
      .limit(1);
    const verified = Boolean(purchase);

    const authorName =
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.username ||
      "Мастер";

    const [created] = await db
      .insert(comments)
      .values({
        tuneId,
        calibratorId: null,
        userId: user.id,
        authorName,
        authorContact: user.username ? `@${user.username}` : null,
        rating,
        body: text,
        isVerifiedPurchase: verified,
      })
      .returning();

    return NextResponse.json(
      {
        ok: true,
        comment: {
          ...created,
          createdAt: created.createdAt.toISOString(),
          isOwn: true,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/comments error:", err);
    return NextResponse.json({ error: "Не удалось отправить отзыв" }, { status: 500 });
  }
}
