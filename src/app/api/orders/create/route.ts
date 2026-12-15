import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { brands, downloadTokens, ecus, models, orders, stocks, tunes } from "@/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { applyDiscount, computeLoyalty, tuneLabel } from "@/lib/format";
import { resolveRequestUser } from "@/lib/telegram";
import { createRobokassaPaymentUrl, isRobokassaSandbox } from "@/lib/robokassa";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

const createOrderSchema = z.object({
  tuneId: z.coerce.number().int().positive(),
});

export async function POST(request: Request) {
  try {
    await ensureSeededOnce();
    const user = await resolveRequestUser(request);
    const body = await request.json();
    const parsed = createOrderSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Некорректный идентификатор прошивки (tuneId)" },
        { status: 400 }
      );
    }

    const [tune] = await db
      .select({
        id: tunes.id,
        title: tunes.title,
        priceRub: tunes.priceRub,
        isActive: tunes.isActive,
        fileName: tunes.fileName,
        displaySizeBytes: tunes.displaySizeBytes,
        isCsCalculated: tunes.isCsCalculated,
        authorName: tunes.authorName,
        tags: tunes.tags,
        swRaw: stocks.swRaw,
        hwRaw: stocks.hwRaw,
        brandName: brands.name,
        modelName: models.name,
        ecuName: ecus.name,
      })
      .from(tunes)
      .innerJoin(stocks, eq(tunes.stockId, stocks.id))
      .innerJoin(models, eq(stocks.modelId, models.id))
      .innerJoin(brands, eq(models.brandId, brands.id))
      .innerJoin(ecus, eq(stocks.ecuId, ecus.id))
      .where(eq(tunes.id, parsed.data.tuneId))
      .limit(1);

    if (!tune || !tune.isActive) {
      return NextResponse.json(
        { error: "Выбранная прошивка не найдена или снята с продажи" },
        { status: 404 }
      );
    }

    // Check loyalty tier & whether this tune was already purchased by this user
    const [[paidStats], prevPaid] = await Promise.all([
      db
        .select({
          paidCount: sql<number>`count(*)::int`,
          totalSpent: sql<number>`coalesce(sum(${orders.amountRub}), 0)::int`,
        })
        .from(orders)
        .where(and(eq(orders.userId, user.id), eq(orders.status, "paid"))),
      db
        .select({
          orderId: orders.id,
          invId: orders.invId,
          token: downloadTokens.token,
          maxDownloads: downloadTokens.maxDownloads,
          downloadsCount: downloadTokens.downloadsCount,
          expiresAt: downloadTokens.expiresAt,
        })
        .from(orders)
        .leftJoin(downloadTokens, eq(downloadTokens.orderId, orders.id))
        .where(
          and(
            eq(orders.userId, user.id),
            eq(orders.tuneId, tune.id),
            eq(orders.status, "paid")
          )
        )
        .orderBy(desc(orders.paidAt))
        .limit(1),
    ]);

    const loyalty = computeLoyalty(paidStats?.totalSpent ?? 0, paidStats?.paidCount ?? 0);
    const discountPct = loyalty.tier.discountPct;
    const finalAmount = applyDiscount(tune.priceRub, discountPct);

    const prev = prevPaid[0];
    const hasActiveToken = Boolean(
      prev?.token &&
        prev.expiresAt &&
        prev.expiresAt.getTime() > Date.now() &&
        (prev.downloadsCount ?? 0) < (prev.maxDownloads ?? 2)
    );

    // Generate next numeric Robokassa InvId
    const [{ maxInv }] = await db
      .select({
        maxInv: sql<number>`coalesce(max(${orders.invId}), 100500)::int`,
      })
      .from(orders);
    const invId = maxInv + 1;

    const description = `Прошивка ${tune.brandName} ${tune.modelName} ${tune.swRaw} (${tuneLabel(tune)})`;
    const robo = createRobokassaPaymentUrl({
      invId,
      amountRub: finalAmount,
      description,
    });

    const [created] = await db
      .insert(orders)
      .values({
        invId,
        userId: user.id,
        tuneId: tune.id,
        amountRub: finalAmount,
        basePriceRub: tune.priceRub,
        discountPct,
        status: "pending",
        paymentProvider: "robokassa",
        paymentUrl: robo.url,
        robokassaSignature: robo.signature,
      })
      .returning();

    return NextResponse.json(
      {
        order: {
          id: created.id,
          invId: created.invId,
          amountRub: created.amountRub,
          basePriceRub: created.basePriceRub,
          discountPct: created.discountPct,
          tierName: loyalty.tier.name,
          alreadyOwned: Boolean(prev),
          activeDownloadUrl: hasActiveToken && prev?.token ? `/api/download/${prev.token}` : null,
          outSum: robo.outSum,
          status: created.status,
          paymentUrl: robo.url,
          signaturePreview: `${robo.signature.slice(0, 12)}…${robo.signature.slice(-8)}`,
          isTest: robo.isTest,
          sandboxMode: isRobokassaSandbox(),
          createdAt: created.createdAt.toISOString(),
          tune: {
            id: tune.id,
            title: tune.title,
            tags: tune.tags,
            isCsCalculated: tune.isCsCalculated,
            fileName: tune.fileName,
            displaySizeBytes: Number(tune.displaySizeBytes),
            authorName: tune.authorName,
            swRaw: tune.swRaw,
            hwRaw: tune.hwRaw,
            vehicleLabel: `${tune.brandName} ${tune.modelName}`,
            ecuName: tune.ecuName,
          },
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/orders/create error:", err);
    return NextResponse.json(
      { error: "Не удалось создать заказ на оплату" },
      { status: 500 }
    );
  }
}
