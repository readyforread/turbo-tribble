"use client";

export interface DownloadResult {
  ok: boolean;
  status: number;
  fileName?: string;
  used?: number;
  max?: number;
  remaining?: number;
  error?: string;
}

export async function triggerProtectedDownload(
  url: string,
  fallbackFileName = "firmware.bin"
): Promise<DownloadResult> {
  const res = await fetch(url, {
    method: "GET",
    cache: "no-store",
  });

  if (!res.ok) {
    let errorMsg = "Срок действия ссылки истек или исчерпан лимит скачиваний";
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) errorMsg = data.error;
    } catch {
      const txt = await res.text().catch(() => "");
      if (txt) errorMsg = txt;
    }
    return { ok: false, status: res.status, error: errorMsg };
  }

  const cd = res.headers.get("content-disposition") || "";
  const match = /filename="?([^"]+)"?/i.exec(cd);
  const fileName = match?.[1] || fallbackFileName;
  const used = Number(res.headers.get("x-downloads-used") || 1);
  const max = Number(res.headers.get("x-downloads-max") || 2);
  const remaining = Number(
    res.headers.get("x-downloads-remaining") ?? Math.max(0, max - used)
  );

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);

  return { ok: true, status: 200, fileName, used, max, remaining };
}
