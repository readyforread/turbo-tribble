import { NextResponse } from "next/server";
import { db } from "@/db";
import { brands, ecus, models, stocks, tunes } from "@/db/schema";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await ensureSeededOnce();
    const { searchParams } = new URL(request.url);
    const brandIdRaw = searchParams.get("brandId");
    const modelIdRaw = searchParams.get("modelId");

    const brandId = brandIdRaw && /^\d+$/.test(brandIdRaw) ? Number(brandIdRaw) : null;
    const modelId = modelIdRaw && /^\d+$/.test(modelIdRaw) ? Number(modelIdRaw) : null;

    const brandRows = await db
      .select({
        id: brands.id,
        name: brands.name,
        slug: brands.slug,
        tunesCount: sql<number>`count(${tunes.id})::int`,
      })
      .from(brands)
      .innerJoin(models, eq(models.brandId, brands.id))
      .innerJoin(stocks, eq(stocks.modelId, models.id))
      .innerJoin(tunes, and(eq(tunes.stockId, stocks.id), eq(tunes.isActive, true)))
      .groupBy(brands.id)
      .orderBy(asc(brands.name));

    const modelConditions: SQL[] = [eq(tunes.isActive, true)];
    if (brandId) modelConditions.push(eq(models.brandId, brandId));

    const modelRows = brandId
      ? await db
          .select({
            id: models.id,
            brandId: models.brandId,
            name: models.name,
            generation: models.generation,
            engineCode: models.engineCode,
            fuelType: models.fuelType,
            tunesCount: sql<number>`count(${tunes.id})::int`,
          })
          .from(models)
          .innerJoin(stocks, eq(stocks.modelId, models.id))
          .innerJoin(tunes, eq(tunes.stockId, stocks.id))
          .where(and(...modelConditions))
          .groupBy(models.id)
          .orderBy(asc(models.name), asc(models.generation))
      : [];

    const ecuConditions: SQL[] = [eq(tunes.isActive, true)];
    if (brandId) ecuConditions.push(eq(models.brandId, brandId));
    if (modelId) ecuConditions.push(eq(models.id, modelId));

    const ecuRows = await db
      .select({
        id: ecus.id,
        vendor: ecus.vendor,
        name: ecus.name,
        family: ecus.family,
        tunesCount: sql<number>`count(${tunes.id})::int`,
      })
      .from(ecus)
      .innerJoin(stocks, eq(stocks.ecuId, ecus.id))
      .innerJoin(models, eq(stocks.modelId, models.id))
      .innerJoin(tunes, eq(tunes.stockId, stocks.id))
      .where(and(...ecuConditions))
      .groupBy(ecus.id)
      .orderBy(asc(ecus.name));

    const [{ totalTunes, totalStocks }] = await db
      .select({
        totalTunes: sql<number>`count(${tunes.id})::int`,
        totalStocks: sql<number>`count(DISTINCT ${stocks.id})::int`,
      })
      .from(tunes)
      .innerJoin(stocks, eq(tunes.stockId, stocks.id))
      .where(eq(tunes.isActive, true));

    return NextResponse.json({
      brands: brandRows,
      models: modelRows,
      ecus: ecuRows,
      totals: {
        brands: brandRows.length,
        stocks: totalStocks,
        tunes: totalTunes,
      },
    });
  } catch (err) {
    console.error("GET /api/catalog/filters error:", err);
    return NextResponse.json(
      { error: "Не удалось загрузить фильтры каталога" },
      { status: 500 }
    );
  }
}
