"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, ExternalLink, Loader2, ShoppingBag, X } from "lucide-react";
import {
  catalogLabel,
  formatBytes,
  formatPriceRub,
  tuneLabel,
  type FirmwareTuneDTO,
  type OrderDTO,
} from "@/lib/format";
import { triggerProtectedDownload } from "@/lib/download-client";
import { PaymentLogos } from "./PaymentLogos";
import { getTelegramHeaders, hapticImpact, hapticNotify, openExternalPaymentLink } from "@/lib/twa";

type Invoice = Pick<OrderDTO, "id" | "invId" | "amountRub" | "paymentUrl"> & {
  sandboxMode: boolean;
  basePriceRub?: number | null;
  discountPct?: number;
  tierName?: string;
  alreadyOwned?: boolean;
  activeDownloadUrl?: string | null;
};
type Receipt = { downloadUrl: string; remainingDownloads: number };
export type CheckoutSelection = { tune: FirmwareTuneDTO } | { order: OrderDTO };

interface CheckoutModalProps {
  selection: CheckoutSelection;
  sandboxMode: boolean;
  onClose: () => void;
  onOrderUpdated: () => void;
  onGoPurchases: () => void;
}

async function issueInvoice(tuneId: number): Promise<Invoice> {
  const response = await fetch("/api/orders/create", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getTelegramHeaders() },
    body: JSON.stringify({ tuneId }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Не удалось создать заказ");
  return data.order;
}

export function CheckoutModal({
  selection, sandboxMode, onClose, onOrderUpdated, onGoPurchases,
}: CheckoutModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const invoiceRequest = useRef<Promise<Invoice> | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(() =>
    "order" in selection
      ? {
          ...selection.order,
          sandboxMode,
        }
      : null
  );
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const tune = "tune" in selection ? selection.tune : selection.order.tune;
  const vehicle = "vehicleLabel" in tune
    ? tune.vehicleLabel
    : `${tune.brandName} ${tune.modelName} (${tune.generation.split("•")[0].trim()})`;

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  useEffect(() => {
    if ("order" in selection) return;
    let active = true;
    invoiceRequest.current ??= issueInvoice(selection.tune.tuneId);
    invoiceRequest.current.then((order) => {
      if (!active) return;
      setInvoice(order);
      onOrderUpdated();
    }).catch((e: unknown) => {
      if (active) setError(e instanceof Error ? e.message : "Не удалось создать заказ");
    });
    return () => { active = false; };
  }, [selection, onOrderUpdated]);

  async function testPayment() {
    if (!invoice?.sandboxMode || busy) return;
    setBusy(true);
    setError("");
    hapticImpact("medium");
    try {
      const res = await fetch(`/api/orders/${invoice.id}/simulate-pay`, {
        method: "POST", headers: getTelegramHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось подтвердить оплату");
      setReceipt({ downloadUrl: data.downloadUrl, remainingDownloads: data.remainingDownloads });
      hapticNotify("success");
      onOrderUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось подтвердить оплату");
      hapticNotify("error");
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!receipt || !receipt.remainingDownloads || busy) return;
    setBusy(true);
    setNote("");
    setError("");
    try {
      const result = await triggerProtectedDownload(receipt.downloadUrl, tune.fileName);
      if (!result.ok) {
        if (result.status === 410) setReceipt({ ...receipt, remainingDownloads: 0 });
        throw new Error(result.error || "Не удалось скачать файл");
      }
      const left = result.remaining ?? Math.max(0, receipt.remainingDownloads - 1);
      setReceipt({ ...receipt, remainingDownloads: left });
      setNote("Файл скачан");
      hapticNotify("success");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Сбой соединения при скачивании");
      hapticNotify("error");
    } finally {
      setBusy(false);
      onOrderUpdated();
    }
  }

  const hasDiscount = Boolean(
    invoice && invoice.discountPct && invoice.discountPct > 0 && invoice.basePriceRub && invoice.basePriceRub > invoice.amountRub
  );

  return (
    <dialog
      ref={dialog}
      className="fv-dialog fv-scroll"
      aria-labelledby="checkout-title"
      onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="px-5 pb-5 sm:px-6 sm:pb-6">
        <div className="flex items-center justify-between py-4 border-b fv-rule">
          <h2 className="text-lg font-semibold tracking-tight" id="checkout-title">
            {receipt ? "Файл готов" : "Оформление покупки"}
          </h2>
          <button type="button" aria-label="Закрыть окно" className="fv-icon -mr-2" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        <div className="space-y-2.5 py-5 border-b fv-rule text-sm">
          <div className="flex items-start justify-between gap-3">
            <strong className="text-base font-semibold">{catalogLabel(vehicle)}</strong>
            {invoice && <span className="font-mono text-xs fv-muted pt-1">#{invoice.invId}</span>}
          </div>
          <p className="fv-accent">{tune.ecuName}</p>
          <p className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-[13px] break-all">
            <span><span className="fv-muted">SW</span> {tune.swRaw}</span>
            <span><span className="fv-muted">HW</span> {tune.hwRaw}</span>
          </p>
          <div className="flex justify-between items-center gap-2 pt-1">
            <span className="font-medium">{tuneLabel(tune)}</span>
            <span className="fv-muted text-xs whitespace-nowrap">{formatBytes(tune.displaySizeBytes)}</span>
          </div>
          <p className="fv-muted text-xs">Калибровщик: {tune.authorName}</p>
        </div>

        {invoice?.alreadyOwned && !receipt && (
          <div
            className="mt-4 p-3 rounded border-l-2 text-xs space-y-2"
            style={{
              backgroundColor: "var(--fv-warn-bg)",
              borderLeftColor: "var(--fv-warn-text)",
              color: "var(--fv-warn-text)",
            }}
          >
            <div className="flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>
                {invoice.activeDownloadUrl
                  ? "Вы уже покупали этот файл, и ссылка на скачивание ещё активна. Не оплачивайте повторно."
                  : "Вы уже покупали этот файл ранее (прошлая ссылка истекла или исчерпана)."}
              </span>
            </div>
            {invoice.activeDownloadUrl && (
              <button
                type="button"
                className="underline font-medium"
                onClick={() => { onClose(); onGoPurchases(); }}
              >
                Перейти в «Мои покупки»
              </button>
            )}
          </div>
        )}

        {error && <p className="fv-error mt-4" role="alert">{error}</p>}
        {!invoice && !error && (
          <div className="fv-muted flex items-center justify-center gap-2 pt-6 text-sm">
            <Loader2 size={18} className="animate-spin" /> Создаём заказ…
          </div>
        )}
        {invoice && !receipt && (
          <div className="space-y-3 pt-4">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <span className="text-sm font-medium">К оплате</span>
                {hasDiscount && (
                  <div className="text-[11.5px] text-[var(--fv-ok-text)]">
                    Скидка {invoice.tierName ? `«${invoice.tierName}» ` : ""}−{invoice.discountPct}%
                  </div>
                )}
              </div>
              <div className="text-right">
                {hasDiscount && (
                  <s className="text-xs fv-muted mr-2 font-mono">
                    {formatPriceRub(invoice.basePriceRub!)}
                  </s>
                )}
                <strong className="text-2xl tracking-tight tabular-nums">
                  {formatPriceRub(invoice.amountRub)}
                </strong>
              </div>
            </div>
            <p className="text-[13px] leading-relaxed fv-muted pb-1">
              После оплаты ссылка появится в покупках и в чате с ботом. Доступны 2 скачивания в течение 24 часов.
            </p>
            {invoice.sandboxMode && (
              <button type="button" className="fv-primary w-full" onClick={testPayment} disabled={busy}>
                {busy && <Loader2 className="animate-spin" size={16} />}
                {busy ? "Проверяем оплату…" : "Тестовая оплата без списания"}
              </button>
            )}
            {invoice.paymentUrl && (
              <button
                type="button"
                disabled={busy}
                className={`w-full ${invoice.sandboxMode ? "fv-secondary" : "fv-primary"}`}
                onClick={() => openExternalPaymentLink(invoice.paymentUrl!)}
              >
                Оплатить через Robokassa <ExternalLink size={15} />
              </button>
            )}
            <div className="flex items-center justify-center gap-3 pt-2 pb-1">
              <PaymentLogos />
            </div>
          </div>
        )}
        {receipt && (
          <div className="space-y-3 pt-5">
            <div className="flex gap-2 items-center text-sm font-medium text-[var(--fv-ok-text)]" role="status">
              <CheckCircle2 size={17} /> {note || "Оплата подтверждена"}
            </div>
            <button type="button" className="fv-primary w-full" onClick={download} disabled={busy || receipt.remainingDownloads <= 0}>
              {busy ? <Loader2 className="animate-spin" size={16} /> : <Download size={16} />}
              {receipt.remainingDownloads > 0 ? `Скачать файл (осталось попыток: ${receipt.remainingDownloads})` : "Скачивания недоступны"}
            </button>
            <button
              type="button" className="fv-secondary w-full"
              onClick={() => { onClose(); onGoPurchases(); }}
            >
              <ShoppingBag size={16} /> Открыть в «Мои покупки»
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
