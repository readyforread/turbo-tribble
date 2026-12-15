import { NextResponse } from "next/server";
import { db } from "@/db";
import { botMessages } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { resolveRequestUser } from "@/lib/telegram";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await ensureSeededOnce();
    const user = await resolveRequestUser(request);
    const { searchParams } = new URL(request.url);
    const channel = searchParams.get("channel") || "user_dm";

    const rows =
      channel === "admin_chat" && user.role === "admin"
        ? await db
            .select()
            .from(botMessages)
            .where(eq(botMessages.recipientType, "admin_chat"))
            .orderBy(desc(botMessages.createdAt))
            .limit(40)
        : await db
            .select()
            .from(botMessages)
            .where(
              and(
                eq(botMessages.recipientType, "user_dm"),
                eq(botMessages.userId, user.id)
              )
            )
            .orderBy(desc(botMessages.createdAt))
            .limit(40);

    return NextResponse.json({
      messages: rows.map((m) => ({
        id: m.id,
        recipientType: m.recipientType,
        title: m.title,
        body: m.body,
        actionUrl: m.actionUrl,
        actionLabel: m.actionLabel,
        deliveryStatus: m.deliveryStatus,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/bot/messages error:", err);
    return NextResponse.json(
      { error: "Не удалось загрузить сообщения Telegram-бота" },
      { status: 500 }
    );
  }
}
