import crypto from "crypto";
import { db, pool } from "@/db";
import {
  brands,
  downloadTokens,
  ecus,
  models,
  orders,
  stocks,
  tunes,
  users,
} from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { formatPriceRub, tuneLabel, type OrderDTO } from "./format";
import { dispatchBotMessage } from "./telegram";

const DEFAULT_MAX_DOWNLOADS = 2;
const TOKEN_TTL_HOURS = 24;

export interface CompleteOrderResult {
  ok: boolean;
  alreadyPaid?: boolean;
  error?: string;
  statusCode: number;
  invId?: number;
  token?: string;
  expiresAt?: string;
}

/**
 * Atomically marks a Robokassa order as `paid` inside a PostgreSQL transaction
 * with `SELECT ... FOR UPDATE` row locking to guarantee strict idempotency.
 */
export async function completePaidOrderAtomic(params: {
  invId: number;
  outSumNum: number;
  origin?: string;
}): Promise<CompleteOrderResult> {
  const client = await pool.connect();
  let orderId: number | null = null;
  let userId: number | null = null;
  let tuneId: number | null = null;
  let amountRub = 0;
  let generatedToken = "";
  let expiresAt = new Date();
  let alreadyPaid = false;

  try {
    await client.query("BEGIN");

    const orderRes = await client.query<{
      id: number;
      inv_id: number;
      user_id: number;
      tune_id: number;
      amount_rub: number;
      status: string;
    }>(
      `SELECT id, inv_id, user_id, tune_id, amount_rub, status
       FROM orders
       WHERE inv_id = $1
       FOR UPDATE`,
      [params.invId]
    );

    const row = orderRes.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return { ok: false, error: "Заказ не найден", statusCode: 404 };
    }

    if (Math.abs(Number(row.amount_rub) - params.outSumNum) > 0.01) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        error: `Несовпадение суммы оплаты: ожидалось ${row.amount_rub}, получено ${params.outSumNum}`,
        statusCode: 400,
      };
    }

    orderId = row.id;
    userId = row.user_id;
    tuneId = row.tune_id;
    amountRub = Number(row.amount_rub);

    if (row.status === "paid") {
      const existingTok = await client.query<{
        token: string;
        expires_at: Date;
      }>(`SELECT token, expires_at FROM download_tokens WHERE order_id = $1`, [
        row.id,
      ]);
      alreadyPaid = true;
      generatedToken = existingTok.rows[0]?.token ?? "";
      expiresAt = existingTok.rows[0]?.expires_at ?? new Date();
      await client.query("COMMIT");
      return {
        ok: true,
        alreadyPaid: true,
        statusCode: 200,
        invId: params.invId,
        token: generatedToken,
        expiresAt: expiresAt.toISOString(),
      };
    }

    await client.query(
      `UPDATE orders
       SET status = 'paid', paid_at = NOW(), bot_notified_at = NOW()
       WHERE id = $1`,
      [row.id]
    );

    generatedToken = crypto.randomBytes(32).toString("base64url");
    expiresAt = new Date(Date.now() + TOKEN_TTL_HOURS * 60 * 60 * 1000);

    await client.query(
      `INSERT INTO download_tokens (token, order_id, user_id, max_downloads, downloads_count, expires_at)
       VALUES ($1, $2, $3, $4, 0, $5)
       ON CONFLICT (order_id) DO NOTHING`,
      [generatedToken, row.id, row.user_id, DEFAULT_MAX_DOWNLOADS, expiresAt]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  // Send Telegram Bot DM receipt with one-time download link outside DB lock
  if (!alreadyPaid && orderId && userId && tuneId) {
    const [details] = await db
      .select({
        telegramId: users.telegramId,
        title: tunes.title,
        tags: tunes.tags,
        swRaw: stocks.swRaw,
        brandName: brands.name,
        modelName: models.name,
        ecuName: ecus.name,
      })
      .from(tunes)
      .innerJoin(stocks, eq(tunes.stockId, stocks.id))
      .innerJoin(models, eq(stocks.modelId, models.id))
      .innerJoin(brands, eq(models.brandId, brands.id))
      .innerJoin(ecus, eq(stocks.ecuId, ecus.id))
      .innerJoin(users, eq(users.id, userId))
      .where(eq(tunes.id, tuneId))
      .limit(1);

    const downloadPath = `/api/download/${generatedToken}`;
    const fullUrl =
      params.origin && /^https?:\/\//i.test(params.origin)
        ? `${params.origin.replace(/\/$/, "")}${downloadPath}`
        : downloadPath;

    await dispatchBotMessage({
      recipientType: "user_dm",
      telegramChatId: details?.telegramId,
      userId,
      orderId,
      title: `Оплата заказа #${params.invId} подтверждена`,
      body: details
        ? `${details.brandName} ${details.modelName} • ${details.ecuName}\nСофт: ${details.swRaw}\nМодификации: ${tuneLabel(details)}\nСумма: ${formatPriceRub(amountRub)}\n\nСсылка действует 24 часа. Доступно 2 скачивания.`
        : `Сумма ${formatPriceRub(amountRub)} зачислена. Файл готов к скачиванию (2 попытки / 24 ч).`,
      actionUrl: fullUrl,
      actionLabel: "Скачать файл .bin (2 попытки)",
    });
  }

  return {
    ok: true,
    alreadyPaid: false,
    statusCode: 200,
    invId: params.invId,
    token: generatedToken,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function fetchUserOrdersDTO(userId: number): Promise<OrderDTO[]> {
  const rows = await db
    .select({
      id: orders.id,
      invId: orders.invId,
      amountRub: orders.amountRub,
      basePriceRub: orders.basePriceRub,
      discountPct: orders.discountPct,
      clientNote: orders.clientNote,
      status: orders.status,
      paymentUrl: orders.paymentUrl,
      createdAt: orders.createdAt,
      paidAt: orders.paidAt,
      tuneId: tunes.id,
      tuneTitle: tunes.title,
      tuneTags: tunes.tags,
      tuneCs: tunes.isCsCalculated,
      tuneFileName: tunes.fileName,
      tuneDisplaySize: tunes.displaySizeBytes,
      tuneAuthor: tunes.authorName,
      swRaw: stocks.swRaw,
      hwRaw: stocks.hwRaw,
      brandName: brands.name,
      modelName: models.name,
      generation: models.generation,
      ecuName: ecus.name,
      token: downloadTokens.token,
      maxDownloads: downloadTokens.maxDownloads,
      downloadsCount: downloadTokens.downloadsCount,
      expiresAt: downloadTokens.expiresAt,
      lastDownloadedAt: downloadTokens.lastDownloadedAt,
    })
    .from(orders)
    .innerJoin(tunes, eq(orders.tuneId, tunes.id))
    .innerJoin(stocks, eq(tunes.stockId, stocks.id))
    .innerJoin(models, eq(stocks.modelId, models.id))
    .innerJoin(brands, eq(models.brandId, brands.id))
    .innerJoin(ecus, eq(stocks.ecuId, ecus.id))
    .leftJoin(downloadTokens, eq(downloadTokens.orderId, orders.id))
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt));

  const now = Date.now();
  return rows.map((r) => {
    let dt: OrderDTO["downloadToken"] = null;
    if (r.token && r.expiresAt) {
      const maxD = r.maxDownloads ?? 2;
      const used = r.downloadsCount ?? 0;
      const remaining = Math.max(0, maxD - used);
      const isExpired = r.expiresAt.getTime() <= now;
      dt = {
        token: r.token,
        maxDownloads: maxD,
        downloadsCount: used,
        remainingDownloads: remaining,
        expiresAt: r.expiresAt.toISOString(),
        isExpired,
        isAvailable: r.status === "paid" && !isExpired && remaining > 0,
        lastDownloadedAt: r.lastDownloadedAt
          ? r.lastDownloadedAt.toISOString()
          : null,
        downloadUrl: `/api/download/${r.token}`,
      };
    }

    return {
      id: r.id,
      invId: r.invId,
      amountRub: r.amountRub,
      basePriceRub: r.basePriceRub,
      discountPct: r.discountPct,
      clientNote: r.clientNote,
      status: r.status,
      paymentUrl: r.paymentUrl,
      createdAt: r.createdAt.toISOString(),
      paidAt: r.paidAt ? r.paidAt.toISOString() : null,
      tune: {
        id: r.tuneId,
        title: r.tuneTitle,
        tags: r.tuneTags,
        isCsCalculated: r.tuneCs,
        fileName: r.tuneFileName,
        displaySizeBytes: Number(r.tuneDisplaySize),
        authorName: r.tuneAuthor,
        swRaw: r.swRaw,
        hwRaw: r.hwRaw,
        vehicleLabel: `${r.brandName} ${r.modelName} (${r.generation.split("•")[0].trim()})`,
        ecuName: r.ecuName,
      },
      downloadToken: dt,
    };
  });
}
