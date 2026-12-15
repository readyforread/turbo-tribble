import crypto from "crypto";
import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { customRequests, users } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import {
  ALLOWED_FIRMWARE_EXTENSIONS,
  formatBytes,
  MAX_UPLOAD_BYTES,
} from "@/lib/format";
import {
  extractBinaryIdentifiersFromAscii,
  isAllowedFirmwareFile,
  REQUESTS_STORAGE_ROOT,
  resolveSafeStoragePath,
} from "@/lib/firmware-server";
import { dispatchBotMessage, resolveRequestUser } from "@/lib/telegram";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await ensureSeededOnce();
    const user = await resolveRequestUser(request);
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope") || "mine";
    const includeAll = scope === "all" && user.role === "admin";

    const baseQuery = db
      .select({
        id: customRequests.id,
        userId: customRequests.userId,
        firstName: users.firstName,
        username: users.username,
        swQuery: customRequests.swQuery,
        hwQuery: customRequests.hwQuery,
        vehicleInfo: customRequests.vehicleInfo,
        requestedOptions: customRequests.requestedOptions,
        comment: customRequests.comment,
        fileName: customRequests.fileName,
        fileSizeBytes: customRequests.fileSizeBytes,
        fileSha256: customRequests.fileSha256,
        detectedIds: customRequests.detectedIds,
        contactInfo: customRequests.contactInfo,
        status: customRequests.status,
        forwardedToTelegram: customRequests.forwardedToTelegram,
        createdAt: customRequests.createdAt,
      })
      .from(customRequests)
      .innerJoin(users, eq(customRequests.userId, users.id));

    const rows = includeAll
      ? await baseQuery.orderBy(desc(customRequests.createdAt)).limit(100)
      : await baseQuery
          .where(eq(customRequests.userId, user.id))
          .orderBy(desc(customRequests.createdAt))
          .limit(50);

    return NextResponse.json({
      requests: rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        userLabel: r.username ? `${r.firstName} (@${r.username})` : r.firstName,
        swQuery: r.swQuery,
        hwQuery: r.hwQuery,
        vehicleInfo: r.vehicleInfo,
        requestedOptions: r.requestedOptions,
        comment: r.comment,
        fileName: r.fileName,
        fileSizeBytes: r.fileSizeBytes ? Number(r.fileSizeBytes) : null,
        fileSha256: r.fileSha256,
        detectedIds: r.detectedIds,
        contactInfo: r.contactInfo,
        status: r.status,
        forwardedToTelegram: r.forwardedToTelegram,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("GET /api/requests error:", err);
    return NextResponse.json(
      { error: "Не удалось загрузить список заявок" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await ensureSeededOnce();
    const user = await resolveRequestUser(request);
    const contentType = request.headers.get("content-type") || "";

    let swQuery = "";
    let hwQuery = "";
    let vehicleInfo = "";
    let comment = "";
    let contactInfo = user.username ? `@${user.username}` : `tg:${user.telegramId}`;
    let requestedOptions: string[] = [];
    let uploadedFile: File | null = null;
    let fallbackFileName = "";
    let fallbackSha256 = "";
    let fallbackSizeBytes: number | null = null;
    let fallbackDetected: string[] = [];

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      swQuery = String(fd.get("swQuery") || "").trim().slice(0, 128);
      hwQuery = String(fd.get("hwQuery") || "").trim().slice(0, 128);
      vehicleInfo = String(fd.get("vehicleInfo") || "").trim().slice(0, 255);
      comment = String(fd.get("comment") || "").trim().slice(0, 1500);
      const c = String(fd.get("contactInfo") || "").trim().slice(0, 128);
      if (c) contactInfo = c;

      const optionsRaw = fd.getAll("options").map((v) => String(v).trim()).filter(Boolean);
      const optionsJson = String(fd.get("optionsJson") || "").trim();
      if (optionsJson) {
        try {
          const parsed = JSON.parse(optionsJson);
          if (Array.isArray(parsed)) {
            requestedOptions = parsed.map((x) => String(x).trim()).filter(Boolean);
          }
        } catch {
          requestedOptions = optionsRaw;
        }
      } else {
        requestedOptions = optionsRaw;
      }

      const f = fd.get("file");
      if (f instanceof File && f.size > 0) {
        uploadedFile = f;
      }
      fallbackFileName = String(fd.get("fileName") || "").trim().slice(0, 255);
      fallbackSha256 = String(fd.get("fileSha256") || "").trim().slice(0, 64);
      const sz = Number(fd.get("fileSizeBytes") || 0);
      if (sz > 0) fallbackSizeBytes = sz;
      const detRaw = String(fd.get("detectedIdsJson") || "").trim();
      if (detRaw) {
        try {
          const parsed = JSON.parse(detRaw);
          if (Array.isArray(parsed)) {
            fallbackDetected = parsed.map((x) => String(x)).slice(0, 16);
          }
        } catch {
          // ignore
        }
      }
    } else {
      const body = (await request.json()) as {
        swQuery?: string;
        hwQuery?: string;
        vehicleInfo?: string;
        options?: string[];
        comment?: string;
        contactInfo?: string;
        fileName?: string;
        fileSha256?: string;
        fileSizeBytes?: number;
        detectedIds?: string[];
      };
      swQuery = (body.swQuery || "").trim().slice(0, 128);
      hwQuery = (body.hwQuery || "").trim().slice(0, 128);
      vehicleInfo = (body.vehicleInfo || "").trim().slice(0, 255);
      comment = (body.comment || "").trim().slice(0, 1500);
      if (body.contactInfo?.trim()) {
        contactInfo = body.contactInfo.trim().slice(0, 128);
      }
      requestedOptions = Array.isArray(body.options)
        ? body.options.map((x) => String(x).trim()).filter(Boolean)
        : [];
      fallbackFileName = (body.fileName || "").trim().slice(0, 255);
      fallbackSha256 = (body.fileSha256 || "").trim().slice(0, 64);
      fallbackSizeBytes = body.fileSizeBytes ?? null;
      fallbackDetected = Array.isArray(body.detectedIds)
        ? body.detectedIds.slice(0, 16)
        : [];
    }

    if (requestedOptions.length === 0) {
      return NextResponse.json(
        { error: "Выберите хотя бы одну желаемую модификацию" },
        { status: 400 }
      );
    }

    let savedFileName: string | null = fallbackFileName || null;
    let savedFileRelPath: string | null = null;
    let savedFileSize: number | null = fallbackSizeBytes;
    let savedSha256: string | null =
      /^[0-9a-f]{64}$/i.test(fallbackSha256) ? fallbackSha256.toLowerCase() : null;
    let detectedIds: string[] = fallbackDetected;

    if (uploadedFile) {
      if (!isAllowedFirmwareFile(uploadedFile.name)) {
        return NextResponse.json(
          {
            error: `Недопустимый формат файла. Разрешены: ${ALLOWED_FIRMWARE_EXTENSIONS.join(", ")}`,
          },
          { status: 400 }
        );
      }
      if (uploadedFile.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: "Файл превышает максимально допустимый размер 16 МБ" },
          { status: 413 }
        );
      }

      const buf = Buffer.from(await uploadedFile.arrayBuffer());
      savedSha256 = crypto.createHash("sha256").update(buf).digest("hex");
      savedFileSize = buf.length;
      savedFileName = path.basename(uploadedFile.name).slice(0, 255);

      const safeStoredName = `${Date.now()}_${savedSha256.slice(0, 12)}_${savedFileName.replace(/[^a-zA-Z0-9._-]+/g, "_")}`;
      const fullPath = resolveSafeStoragePath(REQUESTS_STORAGE_ROOT, safeStoredName);
      fs.mkdirSync(REQUESTS_STORAGE_ROOT, { recursive: true });
      fs.writeFileSync(fullPath, buf);
      savedFileRelPath = safeStoredName;

      const printable = buf.toString("latin1").replace(/[^\x20-\x7E]/g, " ");
      const found = extractBinaryIdentifiersFromAscii(printable);
      if (found.length > 0) {
        detectedIds = found.map((f) => f.raw).slice(0, 12);
        if (!swQuery) swQuery = found[0].raw;
        if (!hwQuery && found[1]) hwQuery = found[1].raw;
      }
    }

    const [created] = await db
      .insert(customRequests)
      .values({
        userId: user.id,
        swQuery: swQuery || null,
        hwQuery: hwQuery || null,
        vehicleInfo: vehicleInfo || null,
        requestedOptions,
        comment: comment || null,
        fileName: savedFileName,
        filePath: savedFileRelPath,
        fileSizeBytes: savedFileSize,
        fileSha256: savedSha256,
        detectedIds: detectedIds.length > 0 ? detectedIds : null,
        contactInfo,
        status: "new",
        forwardedToTelegram: true,
      })
      .returning();

    // Silently forward to private Telegram admin chat (analytics only, zero SLA obligation)
    const lines = [
      vehicleInfo ? `Авто / ЭБУ: ${vehicleInfo}` : null,
      swQuery ? `SW: ${swQuery}` : null,
      hwQuery ? `HW: ${hwQuery}` : null,
      `Опции: ${requestedOptions.join(", ")}`,
      `Контакт: ${contactInfo}`,
      savedFileName
        ? `Файл: ${savedFileName} (${formatBytes(savedFileSize || 0)})`
        : "Файл: не прикреплён",
      savedSha256 ? `SHA-256: ${savedSha256.slice(0, 16)}…` : null,
      comment ? `Комментарий: ${comment}` : null,
      "",
      "Отправлено бесшумно в очередь аналитики спроса (оплата не взималась).",
    ].filter((l) => l !== null);

    await dispatchBotMessage({
      recipientType: "admin_chat",
      userId: user.id,
      requestId: created.id,
      title: `Новый запрос софта #${created.id}`,
      body: lines.join("\n"),
    });

    return NextResponse.json(
      {
        ok: true,
        message:
          "Запрос сохранён и передан в очередь пополнения базы. Оплата не списывалась.",
        request: {
          id: created.id,
          swQuery: created.swQuery,
          hwQuery: created.hwQuery,
          vehicleInfo: created.vehicleInfo,
          requestedOptions: created.requestedOptions,
          comment: created.comment,
          fileName: created.fileName,
          fileSizeBytes: created.fileSizeBytes
            ? Number(created.fileSizeBytes)
            : null,
          fileSha256: created.fileSha256,
          detectedIds: created.detectedIds,
          contactInfo: created.contactInfo,
          status: created.status,
          forwardedToTelegram: created.forwardedToTelegram,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/requests error:", err);
    return NextResponse.json(
      { error: "Не удалось отправить заявку" },
      { status: 500 }
    );
  }
}
