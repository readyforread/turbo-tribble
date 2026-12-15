import { NextResponse } from "next/server";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { resolveRequestUser } from "@/lib/telegram";
import {
  buildResultSignature,
  formatOutSum,
  isRobokassaSandbox,
  verifyResultSignature,
} from "@/lib/robokassa";
import { completePaidOrderAtomic } from "@/lib/orders-server";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!isRobokassaSandbox()) {
      return NextResponse.json(
        { error: "Тестовая оплата отключена в боевом режиме Robokassa" },
        { status: 403 }
      );
    }

    const user = await resolveRequestUser(request);
    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Неверный ID заказа" }, { status: 400 });
    }
    const orderId = Number(id);

    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: "Заказ не найден" }, { status: 404 });
    }

    // Generate authentic ResultURL SHA-256 signature on the server (Password#2 stays server-only)
    const outSum = formatOutSum(order.amountRub);
    const signature = buildResultSignature(outSum, order.invId);

    if (!verifyResultSignature(outSum, order.invId, signature)) {
      return NextResponse.json(
        { error: "Внутренняя ошибка проверки подписи Robokassa" },
        { status: 500 }
      );
    }

    const origin = new URL(request.url).origin;
    const result = await completePaidOrderAtomic({
      invId: order.invId,
      outSumNum: Number(outSum),
      origin,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode }
      );
    }

    return NextResponse.json({
      ok: true,
      webhookResponse: `OK${result.invId}`,
      alreadyPaid: result.alreadyPaid,
      invId: result.invId,
      token: result.token,
      downloadUrl: `/api/download/${result.token}`,
      expiresAt: result.expiresAt,
      maxDownloads: 2,
      remainingDownloads: 2,
    });
  } catch (err) {
    console.error("POST /api/orders/[id]/simulate-pay error:", err);
    return NextResponse.json(
      { error: "Не удалось обработать тестовый платёж" },
      { status: 500 }
    );
  }
}
