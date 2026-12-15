import { NextResponse } from "next/server";
import { verifyResultSignature } from "@/lib/robokassa";
import { completePaidOrderAtomic } from "@/lib/orders-server";

export const dynamic = "force-dynamic";

async function extractRobokassaParams(request: Request): Promise<{
  outSum: string;
  invIdRaw: string;
  signature: string;
}> {
  const url = new URL(request.url);
  const contentType = request.headers.get("content-type") || "";

  let outSum = url.searchParams.get("OutSum") || url.searchParams.get("out_summ") || "";
  let invIdRaw = url.searchParams.get("InvId") || url.searchParams.get("inv_id") || "";
  let signature =
    url.searchParams.get("SignatureValue") ||
    url.searchParams.get("crc") ||
    "";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    outSum = String(body.OutSum ?? outSum);
    invIdRaw = String(body.InvId ?? invIdRaw);
    signature = String(body.SignatureValue ?? signature);
  } else if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    const fd = await request.formData().catch(() => null);
    if (fd) {
      outSum = String(fd.get("OutSum") ?? outSum);
      invIdRaw = String(fd.get("InvId") ?? invIdRaw);
      signature = String(fd.get("SignatureValue") ?? signature);
    }
  } else if (request.method === "POST") {
    const raw = await request.text().catch(() => "");
    if (raw) {
      const sp = new URLSearchParams(raw);
      outSum = sp.get("OutSum") ?? outSum;
      invIdRaw = sp.get("InvId") ?? invIdRaw;
      signature = sp.get("SignatureValue") ?? signature;
    }
  }

  return { outSum: outSum.trim(), invIdRaw: invIdRaw.trim(), signature: signature.trim() };
}

async function handleResultWebhook(request: Request) {
  try {
    const { outSum, invIdRaw, signature } = await extractRobokassaParams(request);
    if (!outSum || !invIdRaw || !signature || !/^\d+$/.test(invIdRaw)) {
      return new NextResponse("bad request: missing OutSum, InvId or SignatureValue", {
        status: 400,
      });
    }

    const invId = Number(invIdRaw);
    const outSumNum = Number(outSum);
    if (!Number.isFinite(outSumNum) || outSumNum <= 0) {
      return new NextResponse("bad request: invalid OutSum", { status: 400 });
    }

    if (!verifyResultSignature(outSum, invId, signature)) {
      return new NextResponse("bad sign", { status: 403 });
    }

    const origin = new URL(request.url).origin;
    const result = await completePaidOrderAtomic({ invId, outSumNum, origin });

    if (!result.ok) {
      return new NextResponse(result.error || "order error", {
        status: result.statusCode,
      });
    }

    const accept = request.headers.get("accept") || "";
    if (accept.includes("application/json")) {
      return NextResponse.json({
        ok: true,
        result: `OK${invId}`,
        alreadyPaid: result.alreadyPaid,
        invId,
      });
    }

    // Standard Robokassa ResultURL acknowledgement format
    return new NextResponse(`OK${invId}`, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch (err) {
    console.error("Robokassa webhook error:", err);
    return new NextResponse("internal error", { status: 500 });
  }
}

export async function POST(request: Request) {
  return handleResultWebhook(request);
}

export async function GET(request: Request) {
  return handleResultWebhook(request);
}
