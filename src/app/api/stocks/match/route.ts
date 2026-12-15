import { NextResponse } from "next/server";
import { db } from "@/db";
import { stocks } from "@/db/schema";
import { eq, ilike, or, sql, type SQL } from "drizzle-orm";
import {
  ALLOWED_FIRMWARE_EXTENSIONS,
  MAX_UPLOAD_BYTES,
  normalizeIdentifier,
  stripLeadingZeros,
} from "@/lib/format";
import {
  extractBinaryIdentifiersFromAscii,
  isAllowedFirmwareFile,
  streamAnalyzeFirmwareFile,
} from "@/lib/firmware-server";
import { fetchTunesByStockIds } from "@/lib/queries-server";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const startedAt = performance.now();
  try {
    await ensureSeededOnce();
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Прикрепите бинарный файл стоковой прошивки (.bin, .ori, .mpc, .fls)" },
        { status: 400 }
      );
    }

    if (!isAllowedFirmwareFile(file.name)) {
      return NextResponse.json(
        {
          error: `Неподдерживаемый формат файла. Доступные расширения: ${ALLOWED_FIRMWARE_EXTENSIONS.join(", ")}`,
        },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "Загруженный файл пуст (0 байт)" },
        { status: 400 }
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Файл превышает максимально допустимый размер 16 МБ" },
        { status: 413 }
      );
    }

    // Stream file in chunks while computing SHA-256 and scanning ASCII ECU strings
    const analysis = await streamAnalyzeFirmwareFile(file, MAX_UPLOAD_BYTES);

    // Also inspect filename for identifier hints if binary had few strings
    const nameIds = extractBinaryIdentifiersFromAscii(
      file.name.replace(/[^\x20-\x7E]/g, " ")
    );
    const mergedMap = new Map(analysis.detectedIds.map((d) => [d.norm, d]));
    for (const nid of nameIds) {
      if (!mergedMap.has(nid.norm)) {
        mergedMap.set(nid.norm, nid);
      }
    }
    const allDetected = Array.from(mergedMap.values());

    // STEP 1: Exact cryptographic SHA-256 stock match
    const exactRows = await db
      .select({ id: stocks.id, swRaw: stocks.swRaw })
      .from(stocks)
      .where(eq(stocks.stockSha256, analysis.sha256))
      .limit(5);

    if (exactRows.length > 0) {
      const idMap = new Map(exactRows.map((r) => [r.id, r.swRaw]));
      const items = await fetchTunesByStockIds(
        exactRows.map((r) => r.id),
        "exact_sha256",
        idMap
      );
      return NextResponse.json({
        matchType: "exact_sha256",
        stepUsed: 1,
        notice: "Точное совпадение контрольного хеша SHA-256 стокового файла",
        fileName: file.name,
        fileSizeBytes: analysis.sizeBytes,
        sha256: analysis.sha256,
        detectedIds: allDetected,
        memoryMap: analysis.memoryMap,
        stats: analysis.stats,
        hexPreview: analysis.hexPreview,
        latencyMs: Number((performance.now() - startedAt).toFixed(1)),
        items,
      });
    }

    // STEP 2: Fallback binary ASCII identifier regex match (OBD vs Bench padding differences)
    if (allDetected.length > 0) {
      const orClauses: SQL[] = [];
      for (const candidate of allDetected.slice(0, 14)) {
        const norm = normalizeIdentifier(candidate.norm);
        const stripped = stripLeadingZeros(norm);
        if (norm.length < 6) continue;
        orClauses.push(eq(stocks.swNorm, norm));
        orClauses.push(ilike(stocks.swNorm, `%${norm}%`));
        orClauses.push(eq(stocks.hwNorm, norm));
        orClauses.push(
          sql`upper(regexp_replace(coalesce(${stocks.calId}, ''), '[^A-Za-z0-9]+', '', 'g')) LIKE ${"%" + norm + "%"}`
        );
        if (stripped !== norm && stripped.length >= 6) {
          orClauses.push(ilike(stocks.swNorm, `%${stripped}%`));
        }
      }

      if (orClauses.length > 0) {
        const combined = or(...orClauses);
        const matchedStocks = combined
          ? await db
              .select({
                id: stocks.id,
                swRaw: stocks.swRaw,
                swNorm: stocks.swNorm,
                hwRaw: stocks.hwRaw,
                hwNorm: stocks.hwNorm,
              })
              .from(stocks)
              .where(combined)
              .limit(10)
          : [];

        if (matchedStocks.length > 0) {
          const matchedIdMap = new Map<number, string>();
          for (const st of matchedStocks) {
            const hit = allDetected.find(
              (d) =>
                st.swNorm.includes(d.norm) ||
                d.norm.includes(st.swNorm) ||
                st.hwNorm === d.norm
            );
            matchedIdMap.set(st.id, hit ? hit.raw : st.swRaw);
          }

          // Prefer SW matches ahead of HW-only matches
          matchedStocks.sort((a, b) => {
            const aSw = allDetected.some(
              (d) => a.swNorm.includes(d.norm) || d.norm.includes(a.swNorm)
            );
            const bSw = allDetected.some(
              (d) => b.swNorm.includes(d.norm) || d.norm.includes(b.swNorm)
            );
            return Number(bSw) - Number(aSw);
          });

          const items = await fetchTunesByStockIds(
            matchedStocks.map((s) => s.id),
            "binary_ascii",
            matchedIdMap
          );

          return NextResponse.json({
            matchType: "binary_ascii",
            stepUsed: 2,
            notice: "Найдено по внутреннему идентификатору софта в файле",
            fileName: file.name,
            fileSizeBytes: analysis.sizeBytes,
            sha256: analysis.sha256,
            detectedIds: allDetected,
            memoryMap: analysis.memoryMap,
            stats: analysis.stats,
            hexPreview: analysis.hexPreview,
            latencyMs: Number((performance.now() - startedAt).toFixed(1)),
            items,
          });
        }
      }
    }

    // STEP 3: Not found — do NOT request payment, guide to custom request form
    return NextResponse.json({
      matchType: "not_found",
      stepUsed: 3,
      notice: "К сожалению, готового решения для этого софта пока нет в базе",
      fileName: file.name,
      fileSizeBytes: analysis.sizeBytes,
      sha256: analysis.sha256,
      detectedIds: allDetected,
      memoryMap: analysis.memoryMap,
      stats: analysis.stats,
      hexPreview: analysis.hexPreview,
      latencyMs: Number((performance.now() - startedAt).toFixed(1)),
      items: [],
    });
  } catch (err) {
    console.error("POST /api/stocks/match error:", err);
    const message =
      err instanceof Error ? err.message : "Ошибка при анализе бинарного файла";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
