import { NextResponse } from "next/server";
import { db } from "@/db";
import { comments } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Неверный отзыв" }, { status: 400 });
    }
    const [updated] = await db
      .update(comments)
      .set({ helpfulCount: sql`${comments.helpfulCount} + 1` })
      .where(eq(comments.id, Number(id)))
      .returning({ id: comments.id, helpfulCount: comments.helpfulCount });

    if (!updated) {
      return NextResponse.json({ error: "Отзыв не найден" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, ...updated });
  } catch (err) {
    console.error("POST helpful error:", err);
    return NextResponse.json({ error: "Не удалось сохранить оценку" }, { status: 500 });
  }
}
