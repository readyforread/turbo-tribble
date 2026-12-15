import { NextResponse } from "next/server";
import { stocks, tunes } from "@/db/schema";
import { eq } from "drizzle-orm";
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
      return NextResponse.json({ error: "Неверный ID прошивки" }, { status: 400 });
    }
    const [tune] = await fetchTuneDTOs({
      where: [eq(tunes.id, Number(id))],
      limit: 1,
    });
    if (!tune) {
      return NextResponse.json({ error: "Прошивка не найдена" }, { status: 404 });
    }
    const siblings = await fetchTuneDTOs({
      where: [eq(stocks.id, tune.stockId)],
      limit: 20,
    });
    return NextResponse.json({ tune, siblings });
  } catch (err) {
    console.error("GET /api/tunes/[id] error:", err);
    return NextResponse.json({ error: "Ошибка загрузки прошивки" }, { status: 500 });
  }
}
