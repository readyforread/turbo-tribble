import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { brands, ecus, models, stocks, tunes } from "@/db/schema";
import { and, eq, ilike, or, sql } from "drizzle-orm";
import {
  catalogLabel,
  extractDtcCodes,
  normalizeIdentifier,
  stripLeadingZeros,
} from "@/lib/format";
import { extractBinaryIdentifiersFromAscii } from "@/lib/firmware-server";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

const schema = z.object({
  text: z.string().min(1).max(16000),
});

interface BatchMatchRow {
  query: string;
  norm: string;
  vendor: string;
  found: boolean;
  tunesCount: number;
  priceFrom: number | null;
  vehicle: string | null;
  ecuName: string | null;
  swRaw: string | null;
  tags: string[];
}

export async function POST(request: Request) {
  try {
    await ensureSeededOnce();
    const body = await request.json().catch(() => ({}));
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Вставьте текст лога идентификации, коды ошибок или список SW/HW" },
        { status: 400 }
      );
    }

    const text = parsed.data.text;
    const dtc = extractDtcCodes(text);
    const recommendedTags = Array.from(new Set(dtc.map((d) => d.tag)));

    // 1. Extract known ECU vendor patterns (PCMflash/BitBox/KTAG logs, chat messages)
    const asciiSafe = text.replace(/[^\x20-\x7E\r\n]/g, " ");
    const detected = extractBinaryIdentifiersFromAscii(asciiSafe);
    const candidateMap = new Map<string, { raw: string; norm: string; vendor: string }>();
    for (const d of detected) {
      candidateMap.set(d.norm, { raw: d.raw, norm: d.norm, vendor: d.vendor });
    }

    // 2. Also inspect standalone line-by-line tokens (batch SW/HW check like "523456\n33U21")
    const dtcSet = new Set(dtc.map((d) => d.code));
    for (const line of text.split(/[\r\n,;]+/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.length > 36 || /\s/.test(trimmed)) continue;
      if (!/^[A-Za-z0-9\-_./]{5,32}$/.test(trimmed)) continue;
      if (!/\d/.test(trimmed)) continue; // must contain at least one digit
      if (dtcSet.has(trimmed.toUpperCase())) continue;
      const norm = normalizeIdentifier(trimmed);
      if (norm.length < 5 || candidateMap.has(norm)) continue;
      candidateMap.set(norm, { raw: trimmed, norm, vendor: "Список" });
      if (candidateMap.size >= 16) break;
    }

    const candidates = Array.from(candidateMap.values()).slice(0, 16);
    const results: BatchMatchRow[] = [];

    for (const c of candidates) {
      const stripped = stripLeadingZeros(c.norm);
      const cond = or(
        eq(stocks.swNorm, c.norm),
        eq(stocks.hwNorm, c.norm),
        ilike(stocks.swNorm, `%${c.norm}%`),
        ilike(stocks.hwNorm, `%${c.norm}%`),
        sql`upper(regexp_replace(coalesce(${stocks.calId}, ''), '[^A-Za-z0-9]+', '', 'g')) LIKE ${"%" + c.norm + "%"}`,
        stripped !== c.norm && stripped.length >= 5
          ? ilike(stocks.swNorm, `%${stripped}%`)
          : undefined
      );

      const rows = cond
        ? await db
            .select({
              swRaw: stocks.swRaw,
              brandName: brands.name,
              modelName: models.name,
              generation: models.generation,
              ecuName: ecus.name,
              priceRub: tunes.priceRub,
              tags: tunes.tags,
            })
            .from(tunes)
            .innerJoin(stocks, eq(tunes.stockId, stocks.id))
            .innerJoin(models, eq(stocks.modelId, models.id))
            .innerJoin(brands, eq(models.brandId, brands.id))
            .innerJoin(ecus, eq(stocks.ecuId, ecus.id))
            .where(and(eq(tunes.isActive, true), cond))
            .limit(20)
        : [];

      if (rows.length === 0) {
        results.push({
          query: c.raw,
          norm: c.norm,
          vendor: c.vendor,
          found: false,
          tunesCount: 0,
          priceFrom: null,
          vehicle: null,
          ecuName: null,
          swRaw: null,
          tags: [],
        });
      } else {
        const first = rows[0];
        const gen = catalogLabel(first.generation.split("•")[0]?.trim() || "");
        const priceFrom = Math.min(...rows.map((r) => r.priceRub));
        const allTags = Array.from(new Set(rows.flatMap((r) => r.tags)));
        results.push({
          query: c.raw,
          norm: c.norm,
          vendor: c.vendor,
          found: true,
          tunesCount: rows.length,
          priceFrom,
          vehicle: `${first.brandName} ${first.modelName}${gen && gen !== "Base" ? ` (${gen})` : ""}`,
          ecuName: first.ecuName,
          swRaw: first.swRaw,
          tags: allTags,
        });
      }
    }

    // Deduplicate identical matched SW rows when a log contained both SW and HW of the same stock
    const seenMatchedSw = new Set<string>();
    const deduped: BatchMatchRow[] = [];
    for (const row of results) {
      if (row.found && row.swRaw) {
        if (seenMatchedSw.has(row.swRaw)) continue;
        seenMatchedSw.add(row.swRaw);
      }
      deduped.push(row);
    }

    return NextResponse.json({
      dtc,
      recommendedTags,
      results: deduped,
      foundCount: deduped.filter((r) => r.found).length,
      missingCount: deduped.filter((r) => !r.found).length,
    });
  } catch (err) {
    console.error("POST /api/stocks/parse-log error:", err);
    return NextResponse.json(
      { error: "Не удалось разобрать текст" },
      { status: 500 }
    );
  }
}
