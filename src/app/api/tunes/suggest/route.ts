import { NextResponse } from "next/server";
import { db } from "@/db";
import { brands, ecus, models, stocks } from "@/db/schema";
import { asc, eq, ilike, or, sql } from "drizzle-orm";
import { normalizeIdentifier, searchDtcPrefix, stripLeadingZeros } from "@/lib/format";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

/**
 * Typeahead for the search field: identifier codes first (they resolve an exact
 * stock), then matching models, ECUs and makes for browsing without typing.
 */
export async function GET(request: Request) {
  const startedAt = performance.now();
  try {
    await ensureSeededOnce();
    const raw = (new URL(request.url).searchParams.get("q") || "").trim();
    if (raw.length < 2) {
      return NextResponse.json({ identifiers: [], models: [], ecus: [], brands: [] });
    }

    const norm = normalizeIdentifier(raw);
    const stripped = stripLeadingZeros(norm);
    const idPattern = `%${norm}%`;
    const textPattern = `%${raw}%`;

    const identWhere = or(
      ilike(stocks.swNorm, idPattern),
      ilike(stocks.hwNorm, idPattern),
      stripped !== norm && stripped.length >= 4
        ? ilike(stocks.swNorm, `%${stripped}%`)
        : undefined
    );

    const identifiers = identWhere
      ? await db
          .select({
            swRaw: stocks.swRaw,
            hwRaw: stocks.hwRaw,
            brandName: brands.name,
            modelName: models.name,
            generation: models.generation,
            ecuName: ecus.name,
          })
          .from(stocks)
          .innerJoin(models, eq(stocks.modelId, models.id))
          .innerJoin(brands, eq(models.brandId, brands.id))
          .innerJoin(ecus, eq(stocks.ecuId, ecus.id))
          .where(identWhere)
          .orderBy(
            asc(sql`length(${stocks.swNorm})`),
            asc(brands.name),
            asc(models.name)
          )
          .limit(6)
      : [];

    const [modelRows, ecuRows, brandRows] = await Promise.all([
      db
        .select({
          id: models.id,
          brandId: models.brandId,
          brandName: brands.name,
          name: models.name,
          generation: models.generation,
        })
        .from(models)
        .innerJoin(brands, eq(models.brandId, brands.id))
        .where(
          or(
            ilike(models.name, textPattern),
            ilike(models.generation, textPattern),
            ilike(models.engineCode, textPattern)
          )
        )
        .orderBy(asc(models.name))
        .limit(4),
      db
        .select({ id: ecus.id, name: ecus.name, vendor: ecus.vendor })
        .from(ecus)
        .where(ilike(ecus.name, textPattern))
        .orderBy(asc(ecus.name))
        .limit(3),
      db
        .select({ id: brands.id, name: brands.name })
        .from(brands)
        .where(ilike(brands.name, textPattern))
        .orderBy(asc(brands.name))
        .limit(2),
    ]);

    const dtc = searchDtcPrefix(raw);

    return NextResponse.json({
      identifiers,
      models: modelRows,
      ecus: ecuRows,
      brands: brandRows,
      dtc,
      latencyMs: Number((performance.now() - startedAt).toFixed(1)),
    });
  } catch (err) {
    console.error("GET /api/tunes/suggest error:", err);
    return NextResponse.json(
      { identifiers: [], models: [], ecus: [], brands: [] },
      { status: 200 }
    );
  }
}
