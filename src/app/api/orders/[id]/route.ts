import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { resolveRequestUser } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  clientNote: z.string().max(240),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveRequestUser(request);
    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Неверный ID заказа" }, { status: 400 });
    }
    const body = await request.json().catch(() => ({}));
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Заметка слишком длинная (макс. 240 символов)" }, { status: 400 });
    }

    const note = parsed.data.clientNote.trim() || null;
    const [updated] = await db
      .update(orders)
      .set({ clientNote: note })
      .where(and(eq(orders.id, Number(id)), eq(orders.userId, user.id)))
      .returning({ id: orders.id, clientNote: orders.clientNote });

    if (!updated) {
      return NextResponse.json({ error: "Заказ не найден" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, id: updated.id, clientNote: updated.clientNote });
  } catch (err) {
    console.error("PATCH /api/orders/[id] error:", err);
    return NextResponse.json({ error: "Не удалось сохранить заметку" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveRequestUser(request);
    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Неверный ID заказа" }, { status: 400 });
    }

    const [deleted] = await db
      .delete(orders)
      .where(
        and(
          eq(orders.id, Number(id)),
          eq(orders.userId, user.id),
          eq(orders.status, "pending")
        )
      )
      .returning({ id: orders.id });

    if (!deleted) {
      return NextResponse.json(
        { error: "Можно отменить только неоплаченный заказ" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, id: deleted.id });
  } catch (err) {
    console.error("DELETE /api/orders/[id] error:", err);
    return NextResponse.json({ error: "Не удалось отменить заказ" }, { status: 500 });
  }
}
