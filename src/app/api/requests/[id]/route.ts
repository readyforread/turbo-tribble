import fs from "fs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { customRequests } from "@/db/schema";
import { eq } from "drizzle-orm";
import { resolveRequestUser } from "@/lib/telegram";
import {
  REQUESTS_STORAGE_ROOT,
  resolveSafeStoragePath,
} from "@/lib/firmware-server";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  status: z.enum(["new", "reviewed", "added_to_base", "archived"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveRequestUser(request);
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }
    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Неверный ID заявки" }, { status: 400 });
    }

    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Некорректный статус заявки" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(customRequests)
      .set({ status: parsed.data.status })
      .where(eq(customRequests.id, Number(id)))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Заявка не найдена" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, id: updated.id, status: updated.status });
  } catch (err) {
    console.error("PATCH /api/requests/[id] error:", err);
    return NextResponse.json(
      { error: "Ошибка обновления статуса заявки" },
      { status: 500 }
    );
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await resolveRequestUser(request);
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }
    const { id } = await context.params;
    if (!/^\d+$/.test(id)) {
      return NextResponse.json({ error: "Неверный ID заявки" }, { status: 400 });
    }

    const [row] = await db
      .select()
      .from(customRequests)
      .where(eq(customRequests.id, Number(id)))
      .limit(1);

    if (!row || !row.filePath) {
      return NextResponse.json(
        { error: "Бинарный файл для этой заявки отсутствует на диске" },
        { status: 404 }
      );
    }

    const fullPath = resolveSafeStoragePath(REQUESTS_STORAGE_ROOT, row.filePath);
    if (!fs.existsSync(fullPath)) {
      return NextResponse.json(
        { error: "Файл не найден на диске" },
        { status: 404 }
      );
    }

    const buf = fs.readFileSync(fullPath);
    const safeName = (row.fileName || `request_${row.id}.bin`).replace(
      /[^a-zA-Z0-9._-]+/g,
      "_"
    );
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/requests/[id] error:", err);
    return NextResponse.json(
      { error: "Не удалось выгрузить файл заявки" },
      { status: 500 }
    );
  }
}
