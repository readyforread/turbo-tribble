import { db } from "@/db";
import { brands, calibrators, ecus, models, stocks, tunes } from "@/db/schema";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { getTuneZeroAnalysis } from "./firmware-server";
import { type FirmwareTuneDTO } from "./format";

export async function fetchTuneDTOs(params: {
  where?: SQL[];
  limit?: number;
  orderByRelevanceQuery?: string;
  matchType?: FirmwareTuneDTO["matchType"];
  matchedIdMap?: Map<number, string>;
}): Promise<FirmwareTuneDTO[]> {
  const conditions: SQL[] = [eq(tunes.isActive, true)];
  if (params.where && params.where.length > 0) {
    conditions.push(...params.where);
  }

  const baseOrder = params.orderByRelevanceQuery
    ? [
        sql`CASE
          WHEN ${stocks.swNorm} = ${params.orderByRelevanceQuery} THEN 0
          WHEN ${stocks.hwNorm} = ${params.orderByRelevanceQuery} THEN 1
          WHEN ${stocks.swNorm} LIKE ${params.orderByRelevanceQuery + "%"} THEN 2
          WHEN ${stocks.swNorm} LIKE ${"%" + params.orderByRelevanceQuery} THEN 3
          ELSE 4
        END`,
        asc(brands.name),
        asc(models.name),
        asc(tunes.priceRub),
      ]
    : [asc(brands.name), asc(models.name), asc(tunes.priceRub)];

  const rows = await db
    .select({
      tuneId: tunes.id,
      stockId: stocks.id,
      brandId: brands.id,
      brandName: brands.name,
      modelId: models.id,
      modelName: models.name,
      generation: models.generation,
      engineCode: models.engineCode,
      fuelType: models.fuelType,
      powerStockHp: models.powerStockHp,
      torqueStockNm: models.torqueStockNm,
      ecuId: ecus.id,
      ecuVendor: ecus.vendor,
      ecuName: ecus.name,
      ecuFamily: ecus.family,
      readMethods: ecus.readMethods,
      swRaw: stocks.swRaw,
      swNorm: stocks.swNorm,
      hwRaw: stocks.hwRaw,
      hwNorm: stocks.hwNorm,
      calId: stocks.calId,
      stockSha256: stocks.stockSha256,
      stockNotes: stocks.notes,
      title: tunes.title,
      tags: tunes.tags,
      isCsCalculated: tunes.isCsCalculated,
      powerAfterHp: tunes.powerAfterHp,
      torqueAfterNm: tunes.torqueAfterNm,
      priceRub: tunes.priceRub,
      displaySizeBytes: tunes.displaySizeBytes,
      fileSizeBytes: tunes.fileSizeBytes,
      fileName: tunes.fileName,
      authorName: tunes.authorName,
      tuneFilePath: tunes.filePath,
      stockFilePath: stocks.filePath,
      tuneSha256: tunes.tuneSha256,
      calibratorId: calibrators.id,
      calibratorName: calibrators.fullName,
      calibratorSlug: calibrators.slug,
      calibratorCity: calibrators.city,
      description: tunes.description,
    })
    .from(tunes)
    .innerJoin(stocks, eq(tunes.stockId, stocks.id))
    .innerJoin(models, eq(stocks.modelId, models.id))
    .innerJoin(brands, eq(models.brandId, brands.id))
    .innerJoin(ecus, eq(stocks.ecuId, ecus.id))
    .leftJoin(calibrators, eq(tunes.calibratorId, calibrators.id))
    .where(and(...conditions))
    .orderBy(...baseOrder)
    .limit(params.limit ?? 60);

  return rows.map((r) => ({
    ...r,
    fileSizeBytes: Number(r.fileSizeBytes),
    displaySizeBytes: Number(r.displaySizeBytes),
    matchType: params.matchType,
    matchedIdentifier: params.matchedIdMap?.get(r.stockId),
    zeroAnalysis: getTuneZeroAnalysis(r.tuneFilePath, r.stockFilePath, r.tuneSha256),
  }));
}

export async function fetchTunesByStockIds(
  stockIds: number[],
  matchType: FirmwareTuneDTO["matchType"],
  matchedIdMap?: Map<number, string>
): Promise<FirmwareTuneDTO[]> {
  if (stockIds.length === 0) return [];
  return fetchTuneDTOs({
    where: [inArray(stocks.id, stockIds)],
    limit: 60,
    matchType,
    matchedIdMap,
  });
}
