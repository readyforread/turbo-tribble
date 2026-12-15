import fs from "fs";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { pool } from "@/db";
import {
  buildDeterministicFirmwareBuffer,
  FIRMWARES_STORAGE_ROOT,
  resolveSafeStoragePath,
} from "@/lib/firmware-server";

export const dynamic = "force-dynamic";

function sanitizeDownloadFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._\-()]+/g, "_");
}

function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  return (request.headers.get("x-real-ip") || "127.0.0.1").slice(0, 64);
}

export async function HEAD() {
  // Never consume a buyer's limited download attempt on browser link preview / HEAD probes
  return new NextResponse(null, { status: 405, headers: { Allow: "GET" } });
}

interface ValidTokenRow {
  token_id: string;
  token_token: string;
  max_downloads: number;
  downloads_count: number;
  file_path: string;
  file_name: string;
  tune_sha256: string;
  tags: string[];
  author_name: string;
  sw_raw: string;
  hw_raw: string;
  ecu_name: string;
  brand_name: string;
  model_name: string;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!token || token.length < 12 || token.length > 128) {
    return NextResponse.json(
      {
        error: "Срок действия ссылки истек или исчерпан лимит скачиваний",
        reason: "invalid_token",
      },
      { status: 410 }
    );
  }

  const ip = getClientIp(request);

  const client = await pool.connect();
  let row: ValidTokenRow | null = null;
  let isUnpaid = false;
  let isExpired = false;
  let isExhausted = false;

  try {
    await client.query("BEGIN");

    const res = await client.query<{
      token_id: string;
      token_token: string;
      max_downloads: number;
      downloads_count: number;
      expires_at: Date;
      order_status: string;
      file_path: string;
      file_name: string;
      tune_sha256: string;
      tags: string[];
      author_name: string;
      sw_raw: string;
      hw_raw: string;
      ecu_name: string;
      brand_name: string;
      model_name: string;
    }>(
      `SELECT
         dt.id AS token_id,
         dt.token AS token_token,
         dt.max_downloads,
         dt.downloads_count,
         dt.expires_at,
         o.status AS order_status,
         t.file_path,
         t.file_name,
         t.tune_sha256,
         t.tags,
         t.author_name,
         s.sw_raw,
         s.hw_raw,
         e.name AS ecu_name,
         b.name AS brand_name,
         m.name AS model_name
       FROM download_tokens dt
       INNER JOIN orders o ON o.id = dt.order_id
       INNER JOIN tunes t ON t.id = o.tune_id
       INNER JOIN stocks s ON s.id = t.stock_id
       INNER JOIN ecus e ON e.id = s.ecu_id
       INNER JOIN models m ON m.id = s.model_id
       INNER JOIN brands b ON b.id = m.brand_id
       WHERE dt.token = $1
       FOR UPDATE OF dt, o`,
      [token]
    );

    const dbRow = res.rows[0] ?? null;

    if (!dbRow) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        {
          error: "Срок действия ссылки истек или исчерпан лимит скачиваний",
          reason: "not_found",
        },
        { status: 410 }
      );
    }

    const now = new Date();
    isUnpaid = dbRow.order_status !== "paid";
    isExpired = now.getTime() >= new Date(dbRow.expires_at).getTime();
    isExhausted = dbRow.downloads_count >= dbRow.max_downloads;

    if (isUnpaid || isExpired || isExhausted) {
      await client.query(
        `INSERT INTO download_logs (token_id, attempt_number, status_code, ip_address, delivery_mode)
         VALUES ($1, $2, 410, $3, 'stream')`,
        [dbRow.token_id, dbRow.downloads_count + 1, ip]
      );
      await client.query("COMMIT");

      const reason = isUnpaid
        ? "order_not_paid"
        : isExhausted
          ? "limit_exhausted"
          : "link_expired";

      return NextResponse.json(
        {
          error: "Срок действия ссылки истек или исчерпан лимит скачиваний",
          reason,
          downloadsCount: dbRow.downloads_count,
          maxDownloads: dbRow.max_downloads,
          expiresAt: new Date(dbRow.expires_at).toISOString(),
        },
        {
          status: 410,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }

    row = {
      token_id: dbRow.token_id,
      token_token: dbRow.token_token,
      max_downloads: dbRow.max_downloads,
      downloads_count: dbRow.downloads_count,
      file_path: dbRow.file_path,
      file_name: dbRow.file_name,
      tune_sha256: dbRow.tune_sha256,
      tags: dbRow.tags,
      author_name: dbRow.author_name,
      sw_raw: dbRow.sw_raw,
      hw_raw: dbRow.hw_raw,
      ecu_name: dbRow.ecu_name,
      brand_name: dbRow.brand_name,
      model_name: dbRow.model_name,
    };

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("GET /api/download/[token] error:", err);
    return NextResponse.json(
      { error: "Внутренняя ошибка при проверке ссылки скачивания" },
      { status: 500 }
    );
  } finally {
    client.release();
  }

  if (!row) {
    return NextResponse.json(
      { error: "Срок действия ссылки истек или исчерпан лимит скачиваний", reason: "not_found" },
      { status: 410 }
    );
  }

  const usedAfter = row.downloads_count + 1;
  const remainingAfter = Math.max(0, row.max_downloads - usedAfter);
  const fileName = sanitizeDownloadFilename(row.file_name);

  let fullPath = "";
  try {
    fullPath = resolveSafeStoragePath(FIRMWARES_STORAGE_ROOT, row.file_path);
  } catch {
    return NextResponse.json({ error: "Небезопасный путь к файлу" }, { status: 400 });
  }

  const hasFile = fs.existsSync(fullPath);
  const fileSize = hasFile ? fs.statSync(fullPath).size : 0;

  const baseHeaders: Record<string, string> = {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="${fileName}"`,
    "Cache-Control": "private, no-store, no-cache, must-revalidate",
    "X-Content-Type-Options": "nosniff",
    "X-Downloads-Used": String(usedAfter),
    "X-Downloads-Max": String(row.max_downloads),
    "X-Downloads-Remaining": String(remainingAfter),
  };

  let nodeStream: NodeJS.ReadableStream;
  if (hasFile) {
    nodeStream = fs.createReadStream(fullPath);
  } else {
    // Deterministic fallback (same bytes the process generated for this tune)
    const buf = buildDeterministicFirmwareBuffer({
      seedKey: `FALLBACK:${row.tune_sha256}`,
      ecuName: row.ecu_name,
      vehicleLabel: `${row.brand_name} ${row.model_name}`,
      swRaw: row.sw_raw,
      hwRaw: row.hw_raw,
      tags: row.tags,
      authorName: row.author_name,
      kind: "TUNE",
      sizeBytes: 16384,
    });
    // Stream the buffer as if it were on disk; same charge-on-completion semantics.
    nodeStream = Readable.from([buf] as never);
  }

  const tokenId = row.token_id;
  const tokenToken = row.token_token;

  nodeStream.on("finish", () => {
    // Charge a single download attempt only after the full file was sent.
    pool
      .query(`UPDATE download_tokens SET downloads_count = downloads_count + 1, last_downloaded_at = NOW() WHERE token = $1`, [tokenToken])
      .then(() =>
        pool.query(
          `INSERT INTO download_logs (token_id, attempt_number, status_code, ip_address, delivery_mode)
           VALUES ($1, $2, 200, $3, 'stream')`,
          [tokenId, usedAfter, ip]
        )
      )
      .catch((err) => console.error("charge download attempt failed", err));
  });

  return new Response(Readable.toWeb(nodeStream as never) as ReadableStream, {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": hasFile ? String(fileSize) : "16384",
    },
  });
}
