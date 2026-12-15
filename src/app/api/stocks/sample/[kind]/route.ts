import fs from "fs";
import { NextResponse } from "next/server";
import {
  buildDeterministicFirmwareBuffer,
  FIRMWARES_STORAGE_ROOT,
  resolveSafeStoragePath,
} from "@/lib/firmware-server";
import { db } from "@/db";
import { stocks } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureSeededOnce } from "@/db/seed-data";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ kind: string }> }
) {
  await ensureSeededOnce();
  const { kind } = await context.params;

  if (kind === "exact") {
    const [bmw] = await db
      .select()
      .from(stocks)
      .where(eq(stocks.swNorm, "1037523456"))
      .limit(1);

    let buf: Buffer;
    const fileName = bmw?.fileName || "BMW_320d_Bosch_EDC17C50_1037523456_ORI.bin";
    if (bmw) {
      const fullPath = resolveSafeStoragePath(FIRMWARES_STORAGE_ROOT, bmw.filePath);
      if (fs.existsSync(fullPath)) {
        buf = fs.readFileSync(fullPath);
      } else {
        buf = buildDeterministicFirmwareBuffer({
          seedKey: `STOCK:bmw:320d:${bmw.swRaw}:${bmw.hwRaw}`,
          ecuName: "Bosch EDC17C50",
          vehicleLabel: "BMW 320d F30 • 2.0d B47 (190 л.с.)",
          swRaw: bmw.swRaw,
          hwRaw: bmw.hwRaw,
          calId: bmw.calId,
          kind: "STOCK",
        });
      }
    } else {
      return NextResponse.json({ error: "Тестовый сток не найден" }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (kind === "padded") {
    // OBD dump padded with extra 0xFF region -> SHA-256 differs, ASCII SW string matches VW Tiguan EDC17C74
    const buf = buildDeterministicFirmwareBuffer({
      seedKey: "OBD_PCMFLASH_VARIANT:volkswagen:Tiguan:04L906026EK_4518",
      ecuName: "Bosch EDC17C74",
      vehicleLabel: "Volkswagen Tiguan II AD1 2.0 TDI OBD",
      swRaw: "04L906026EK_4518",
      hwRaw: "04L907309P",
      kind: "STOCK",
      sizeBytes: 18432,
      padPrefixBytes: 2048,
    });
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="PCMflash_OBD_readout_dump.bin"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (kind === "rare") {
    // Unknown ECU software -> triggers Scenario C (not found, no payment, send to request)
    const buf = buildDeterministicFirmwareBuffer({
      seedKey: "RARE_UNKNOWN:porsche:macan:10SW998877",
      ecuName: "Bosch MG1CS047",
      vehicleLabel: "Porsche Macan S 2.9T",
      swRaw: "10SW998877",
      hwRaw: "0261S99410",
      kind: "STOCK",
      sizeBytes: 16384,
    });
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="Porsche_Macan_MG1CS047_10SW998877_ORI.bin"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json({ error: "Неизвестный тип тестового дампа" }, { status: 400 });
}
