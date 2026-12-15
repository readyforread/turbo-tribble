import { NextResponse } from "next/server";
import { computeLoyalty } from "@/lib/format";
import { resolveRequestUser } from "@/lib/telegram";
import { fetchUserOrdersDTO } from "@/lib/orders-server";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await ensureSeededOnce();
    const user = await resolveRequestUser(request);
    const items = await fetchUserOrdersDTO(user.id);
    const paid = items.filter((o) => o.status === "paid");
    const totalSpentRub = paid.reduce((sum, o) => sum + o.amountRub, 0);
    const loyalty = computeLoyalty(totalSpentRub, paid.length);
    return NextResponse.json({
      orders: items,
      activeCount: items.filter((o) => o.downloadToken?.isAvailable).length,
      paidCount: paid.length,
      loyalty,
    });
  } catch (err) {
    console.error("GET /api/orders/my error:", err);
    return NextResponse.json(
      { error: "Не удалось загрузить историю покупок" },
      { status: 500 }
    );
  }
}
