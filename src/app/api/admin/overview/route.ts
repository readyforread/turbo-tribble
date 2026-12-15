import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { db, pool } from "@/db";
import {
  brands,
  customRequests,
  downloadLogs,
  downloadTokens,
  ecus,
  models,
  orders,
  stocks,
  tunes,
} from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { resolveRequestUser } from "@/lib/telegram";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

function readRepoArtifact(relPath: string): string {
  try {
    const full = path.join(process.cwd(), relPath);
    if (!fs.existsSync(full)) return `// Файл ${relPath} не найден`;
    return fs.readFileSync(full, "utf8");
  } catch {
    return `// Не удалось прочитать ${relPath}`;
  }
}

export async function GET(request: Request) {
  try {
    await ensureSeededOnce();
    const user = await resolveRequestUser(request);
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }

    const client = await pool.connect();
    let pgTrgmVersion: string | null = null;
    let trigramLatencyMs = 0;
    let ginIndexes: string[] = [];

    try {
      const extRes = await client.query<{ extversion: string }>(
        `SELECT extversion FROM pg_extension WHERE extname = 'pg_trgm'`
      );
      pgTrgmVersion = extRes.rows[0]?.extversion ?? null;

      const idxRes = await client.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexdef ILIKE '%gin%' ORDER BY indexname`
      );
      ginIndexes = idxRes.rows.map((r) => r.indexname);

      const t0 = performance.now();
      await client.query(
        `SELECT id, sw_raw FROM stocks WHERE sw_norm ILIKE '%523456%' LIMIT 5`
      );
      trigramLatencyMs = Number((performance.now() - t0).toFixed(2));
    } finally {
      client.release();
    }

    const [
      [{ count: brandsCount }],
      [{ count: modelsCount }],
      [{ count: ecusCount }],
      [{ count: stocksCount }],
      [{ count: tunesCount }],
      [{ count: paidOrdersCount, revenue: paidRevenueRub }],
      [{ count: pendingOrdersCount }],
      [{ count: openRequestsCount }],
      [{ count: totalRequestsCount }],
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(brands),
      db.select({ count: sql<number>`count(*)::int` }).from(models),
      db.select({ count: sql<number>`count(*)::int` }).from(ecus),
      db.select({ count: sql<number>`count(*)::int` }).from(stocks),
      db.select({ count: sql<number>`count(*)::int` }).from(tunes),
      db
        .select({
          count: sql<number>`count(*)::int`,
          revenue: sql<number>`coalesce(sum(${orders.amountRub}), 0)::int`,
        })
        .from(orders)
        .where(eq(orders.status, "paid")),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(orders)
        .where(eq(orders.status, "pending")),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(customRequests)
        .where(eq(customRequests.status, "new")),
      db.select({ count: sql<number>`count(*)::int` }).from(customRequests),
    ]);

    const authorDistribution = await db
      .select({
        authorName: tunes.authorName,
        tunesCount: sql<number>`count(*)::int`,
      })
      .from(tunes)
      .groupBy(tunes.authorName)
      .orderBy(desc(sql`count(*)`));

    const recentDownloads = await db
      .select({
        id: downloadLogs.id,
        attemptNumber: downloadLogs.attemptNumber,
        statusCode: downloadLogs.statusCode,
        ipAddress: downloadLogs.ipAddress,
        deliveryMode: downloadLogs.deliveryMode,
        createdAt: downloadLogs.createdAt,
        invId: orders.invId,
        fileName: tunes.fileName,
      })
      .from(downloadLogs)
      .innerJoin(downloadTokens, eq(downloadLogs.tokenId, downloadTokens.id))
      .innerJoin(orders, eq(downloadTokens.orderId, orders.id))
      .innerJoin(tunes, eq(orders.tuneId, tunes.id))
      .orderBy(desc(downloadLogs.createdAt))
      .limit(12);

    const artifacts = [
      {
        id: "schema",
        label: "db/schema.sql",
        description: "PostgreSQL 15+ DDL, pg_trgm GIN-индексы, ограничения целостности",
        language: "sql",
        content: readRepoArtifact("db/schema.sql"),
      },
      {
        id: "nginx",
        label: "nginx/nginx.conf",
        description: "Конфигурация Nginx с internal; и zero-copy X-Accel-Redirect для 80 ГБ",
        language: "nginx",
        content: readRepoArtifact("nginx/nginx.conf"),
      },
      {
        id: "importer",
        label: "scripts/import_archive.py",
        description: "CLI-скрипт массового импорта 15 000 пар с --dry-run и import_errors.csv",
        language: "python",
        content: readRepoArtifact("scripts/import_archive.py"),
      },
      {
        id: "prices",
        label: "scripts/prices_sample.csv",
        description: "Матрица CSV прайс-листа по марке, ЭБУ и набору модификаций",
        language: "csv",
        content: readRepoArtifact("scripts/prices_sample.csv"),
      },
      {
        id: "compose",
        label: "docker-compose.yml",
        description: "Production Docker-стек (PostgreSQL 16 + App + Nginx + RO volume 80 ГБ)",
        language: "yaml",
        content: readRepoArtifact("docker-compose.yml"),
      },
    ];

    return NextResponse.json({
      telemetry: {
        pgTrgmActive: Boolean(pgTrgmVersion),
        pgTrgmVersion: pgTrgmVersion || "—",
        ginIndexes,
        trigramLatencyMs,
        deliveryMode:
          process.env.USE_X_ACCEL_REDIRECT === "true"
            ? "X-Accel-Redirect (Nginx)"
            : "Protected Stream (X-Accel ready)",
        storageIsolated: true,
      },
      counts: {
        brands: brandsCount,
        models: modelsCount,
        ecus: ecusCount,
        stocks: stocksCount,
        tunes: tunesCount,
        paidOrders: paidOrdersCount,
        pendingOrders: pendingOrdersCount,
        paidRevenueRub,
        openRequests: openRequestsCount,
        totalRequests: totalRequestsCount,
      },
      authorDistribution,
      recentDownloads: recentDownloads.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
      })),
      artifacts,
    });
  } catch (err) {
    console.error("GET /api/admin/overview error:", err);
    return NextResponse.json(
      { error: "Не удалось получить системную телеметрию" },
      { status: 500 }
    );
  }
}
