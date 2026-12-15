import { NextResponse } from "next/server";
import { brands, ecus, models, stocks, tunes } from "@/db/schema";
import { eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { DTC_CATALOG, normalizeIdentifier, stripLeadingZeros } from "@/lib/format";
import { fetchTuneDTOs } from "@/lib/queries-server";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const startedAt = performance.now();
  try {
    await ensureSeededOnce();
    const { searchParams } = new URL(request.url);
    const rawQuery = (searchParams.get("q") || "").trim();
    const brandIdRaw = searchParams.get("brandId");
    const modelIdRaw = searchParams.get("modelId");
    const ecuIdRaw = searchParams.get("ecuId");
    const tag = (searchParams.get("tag") || "").trim();
    const csOnly = searchParams.get("csOnly") === "true";
    const limitRaw = Number(searchParams.get("limit") || 60);
    const limit = Number.isFinite(limitRaw)
      ? Math.min(Math.max(limitRaw, 1), 100)
      : 60;

    const conditions: SQL[] = [];
    let normalizedQuery = "";

    if (rawQuery.length > 0) {
      normalizedQuery = normalizeIdentifier(rawQuery);
      const stripped = stripLeadingZeros(normalizedQuery);
      const textPattern = `%${rawQuery}%`;
      const normPattern = `%${normalizedQuery}%`;
      const strippedPattern = `%${stripped}%`;

      const orBranches: SQL[] = [
        ilike(brands.name, textPattern),
        ilike(models.name, textPattern),
        ilike(models.generation, textPattern),
        ilike(models.engineCode, textPattern),
        ilike(ecus.name, textPattern),
        ilike(stocks.swRaw, textPattern),
        ilike(stocks.hwRaw, textPattern),
        ilike(stocks.calId, textPattern),
        ilike(tunes.title, textPattern),
      ];

      if (normalizedQuery.length >= 2) {
        orBranches.push(ilike(stocks.swNorm, normPattern));
        orBranches.push(ilike(stocks.hwNorm, normPattern));
        orBranches.push(
          sql`upper(regexp_replace(coalesce(${stocks.calId}, ''), '[^A-Za-z0-9]+', '', 'g')) LIKE ${normPattern}`
        );
      }

      if (stripped !== normalizedQuery && stripped.length >= 4) {
        orBranches.push(ilike(stocks.swNorm, strippedPattern));
        orBranches.push(ilike(stocks.hwNorm, strippedPattern));
      }

      const dtcHit = DTC_CATALOG[normalizedQuery];
      if (dtcHit) {
        orBranches.push(sql`${tunes.tags} @> ARRAY[${dtcHit.tag}]::text[]`);
      }

      const combined = or(...orBranches);
      if (combined) conditions.push(combined);
    }

    if (brandIdRaw && /^\d+$/.test(brandIdRaw)) {
      conditions.push(eq(brands.id, Number(brandIdRaw)));
    }
    if (modelIdRaw && /^\d+$/.test(modelIdRaw)) {
      conditions.push(eq(models.id, Number(modelIdRaw)));
    }
    if (ecuIdRaw && /^\d+$/.test(ecuIdRaw)) {
      conditions.push(eq(ecus.id, Number(ecuIdRaw)));
    }
    if (tag) {
      conditions.push(sql`${tunes.tags} @> ARRAY[${tag}]::text[]`);
    }
    if (csOnly) {
      conditions.push(eq(tunes.isCsCalculated, true));
    }
    const stockIdRaw = searchParams.get("stockId");
    if (stockIdRaw && /^\d+$/.test(stockIdRaw)) {
      conditions.push(eq(stocks.id, Number(stockIdRaw)));
    }
    const toolsRaw = searchParams.getAll("tools").flatMap((v) => v.split(",")).map((v) => v.trim()).filter(Boolean).slice(0, 12);
    if (toolsRaw.length > 0) {
      const toolOr = or(...toolsRaw.map((tool) => ilike(ecus.readMethods, `%${tool}%`)));
      if (toolOr) conditions.push(toolOr);
    }
    const ids = searchParams
      .getAll("ids")
      .flatMap((v) => v.split(","))
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0)
      .slice(0, 200);
    if (ids.length > 0) {
      conditions.push(inArray(tunes.id, ids));
    }

    const items = await fetchTuneDTOs({
      where: conditions,
      limit,
      orderByRelevanceQuery: normalizedQuery.length >= 2 ? normalizedQuery : undefined,
      matchType: rawQuery ? "text_search" : "catalog",
    });

    const latencyMs = Number((performance.now() - startedAt).toFixed(1));
    const uniqueStocks = new Set(items.map((i) => i.stockId)).size;

    return NextResponse.json({
      query: rawQuery,
      normalizedQuery,
      totalTunes: items.length,
      totalStocks: uniqueStocks,
      latencyMs,
      items,
    });
  } catch (err) {
    console.error("GET /api/tunes/search error:", err);
    return NextResponse.json(
      { error: "Ошибка поиска по базе прошивок" },
      { status: 500 }
    );
  }
}
