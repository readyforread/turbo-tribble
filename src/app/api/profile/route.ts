import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { comments, customRequests, orders, users } from "@/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { computeLoyalty } from "@/lib/format";
import { resolveRequestUser } from "@/lib/telegram";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  workshopName: z.string().trim().max(120).optional(),
  city: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(32).optional(),
  email: z.string().trim().max(160).optional(),
  notifyOrders: z.boolean().optional(),
  notifyReplies: z.boolean().optional(),
});

function publicUser(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    telegramId: u.telegramId,
    username: u.username,
    firstName: u.firstName,
    lastName: u.lastName,
    role: u.role,
    workshopName: u.workshopName,
    city: u.city,
    phone: u.phone,
    email: u.email,
    notifyOrders: u.notifyOrders,
    notifyReplies: u.notifyReplies,
    createdAt: u.createdAt.toISOString(),
    isTelegramVerified: u.isTelegramVerified,
  };
}

export async function GET(request: Request) {
  try {
    await ensureSeededOnce();
    const user = await resolveRequestUser(request);

    const [[paid], [totals], myComments, [requestCount]] = await Promise.all([
      db
        .select({
          count: sql<number>`count(*)::int`,
          spent: sql<number>`coalesce(sum(${orders.amountRub}), 0)::int`,
        })
        .from(orders)
        .where(and(eq(orders.userId, user.id), eq(orders.status, "paid"))),
      db
        .select({
          orders: sql<number>`count(*)::int`,
          active: sql<number>`count(*) filter (where ${orders.status} = 'pending')::int`,
        })
        .from(orders)
        .where(eq(orders.userId, user.id)),
      db
        .select({
          id: comments.id,
          rating: comments.rating,
          body: comments.body,
          createdAt: comments.createdAt,
          tuneId: comments.tuneId,
          calibratorId: comments.calibratorId,
          helpfulCount: comments.helpfulCount,
          isVerifiedPurchase: comments.isVerifiedPurchase,
        })
        .from(comments)
        .where(eq(comments.userId, user.id))
        .orderBy(desc(comments.createdAt))
        .limit(30),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(customRequests)
        .where(eq(customRequests.userId, user.id)),
    ]);

    return NextResponse.json({
      user: publicUser(user),
      stats: {
        paidCount: paid.count,
        totalSpentRub: paid.spent,
        ordersTotal: totals.orders,
        pendingOrders: totals.active,
        requests: requestCount.count,
        reviews: myComments.length,
      },
      loyalty: computeLoyalty(paid.spent, paid.count),
      reviews: myComments.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
    });
  } catch (err) {
    console.error("GET /api/profile error:", err);
    return NextResponse.json({ error: "Не удалось загрузить профиль" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await resolveRequestUser(request);
    const body = await request.json().catch(() => ({}));
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Проверьте заполнение полей" }, { status: 400 });
    }

    const patch = parsed.data;
    const [updated] = await db
      .update(users)
      .set({
        workshopName: patch.workshopName !== undefined ? patch.workshopName || null : user.workshopName,
        city: patch.city !== undefined ? patch.city || null : user.city,
        phone: patch.phone !== undefined ? patch.phone || null : user.phone,
        email: patch.email !== undefined ? patch.email || null : user.email,
        notifyOrders: patch.notifyOrders ?? user.notifyOrders,
        notifyReplies: patch.notifyReplies ?? user.notifyReplies,
      })
      .where(eq(users.id, user.id))
      .returning();

    return NextResponse.json({ ok: true, user: publicUser(updated) });
  } catch (err) {
    console.error("PATCH /api/profile error:", err);
    return NextResponse.json({ error: "Не удалось сохранить профиль" }, { status: 500 });
  }
}
