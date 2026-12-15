import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/telegram";
import { isRobokassaSandbox } from "@/lib/robokassa";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await ensureSeededOnce();
    const user = await resolveRequestUser(request);
    return NextResponse.json({
      user: {
        id: user.id,
        telegramId: user.telegramId,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        isTelegramVerified: user.isTelegramVerified,
        sandboxMode: isRobokassaSandbox(),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ошибка авторизации";
    return NextResponse.json({ error: message }, { status: 401 });
  }
}

export async function POST(request: Request) {
  try {
    await ensureSeededOnce();
    let initDataHeader = request.headers.get("x-telegram-init-data") || "";
    if (!initDataHeader) {
      const body = (await request.json().catch(() => ({}))) as {
        initData?: string;
      };
      initDataHeader = body.initData || "";
    }
    const headers = new Headers(request.headers);
    if (initDataHeader) {
      headers.set("x-telegram-init-data", initDataHeader);
    }
    const syntheticReq = new Request(request.url, { headers });
    const user = await resolveRequestUser(syntheticReq);

    return NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        telegramId: user.telegramId,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        isTelegramVerified: user.isTelegramVerified,
        sandboxMode: isRobokassaSandbox(),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ошибка авторизации";
    return NextResponse.json({ error: message }, { status: 401 });
  }
}
