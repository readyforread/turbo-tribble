import crypto from "crypto";
import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/telegram";
import { FIRMWARES_STORAGE_ROOT } from "@/lib/firmware-server";
import { pickAuthorDeterministic } from "@/lib/format";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

interface DryRunEntry {
  folder: string;
  stockFile: string;
  tuneFile: string;
  sha256Short: string;
  sizeBytes: number;
  detectedTags: string[];
  isCsCalculated: boolean;
  authorName: string;
  status: "ok" | "warning";
}

function walkLeafDirs(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = entries.filter((e) => e.isFile() && e.name.endsWith(".bin"));
  if (files.length > 0) {
    acc.push(dir);
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      walkLeafDirs(path.join(dir, e.name), acc);
    }
  }
  return acc;
}

function detectTags(name: string): string[] {
  const tags: string[] = [];
  if (/stage1|st1/i.test(name)) tags.push("Stage 1");
  if (/stage2|st2/i.test(name)) tags.push("Stage 2");
  if (/euro2|_e2/i.test(name)) tags.push("Euro-2");
  if (/dpf/i.test(name)) tags.push("DPF Off");
  if (/egr/i.test(name)) tags.push("EGR Off");
  if (/adblue|scr/i.test(name)) tags.push("AdBlue Off");
  if (/tva/i.test(name)) tags.push("TVA Off");
  if (/flaps/i.test(name)) tags.push("Flaps Off");
  if (/immo/i.test(name)) tags.push("Immo Off");
  return tags.length > 0 ? tags : ["Stage 1"];
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  try {
    await ensureSeededOnce();
    const user = await resolveRequestUser(request);
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Недостаточно прав" }, { status: 403 });
    }

    const leafDirs = walkLeafDirs(FIRMWARES_STORAGE_ROOT);
    const preview: DryRunEntry[] = [];
    let totalStocks = 0;
    let totalTunes = 0;
    let errors = 0;

    for (const dir of leafDirs) {
      const files = fs
        .readdirSync(dir)
        .filter((f) => f.toLowerCase().endsWith(".bin"))
        .sort();
      const stockFile = files.find((f) => /_ORI\.bin$/i.test(f));
      const tuneFiles = files.filter((f) => !/_ORI\.bin$/i.test(f));
      if (!stockFile || tuneFiles.length === 0) {
        errors += 1;
        continue;
      }
      totalStocks += 1;
      for (const tf of tuneFiles) {
        totalTunes += 1;
        if (preview.length < 18) {
          const buf = fs.readFileSync(path.join(dir, tf));
          const sha = crypto.createHash("sha256").update(buf).digest("hex");
          preview.push({
            folder: path.relative(FIRMWARES_STORAGE_ROOT, dir),
            stockFile,
            tuneFile: tf,
            sha256Short: `${sha.slice(0, 12)}…`,
            sizeBytes: buf.length,
            detectedTags: detectTags(tf),
            isCsCalculated: !/nocs/i.test(tf),
            authorName: pickAuthorDeterministic(sha),
            status: "ok",
          });
        }
      }
    }

    return NextResponse.json({
      dryRun: true,
      scannedFolders: leafDirs.length,
      stocksDetected: totalStocks,
      tunesDetected: totalTunes,
      errorsCount: errors,
      elapsedMs: Number((performance.now() - startedAt).toFixed(1)),
      storageRoot: "storage/firmwares (изолировано от /public)",
      preview,
    });
  } catch (err) {
    console.error("POST /api/admin/dry-run-import error:", err);
    return NextResponse.json(
      { error: "Ошибка тестового прогона импорта" },
      { status: 500 }
    );
  }
}
