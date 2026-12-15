"use client";

import { useEffect, useRef, useState } from "react";
import { Check, GitCompareArrows, Loader2, Minus, ShoppingCart, X } from "lucide-react";
import {
  applyDiscount,
  catalogLabel,
  computeRetailPrice,
  formatBytes,
  formatPriceRub,
  type ClientModeConfig,
  type FirmwareTuneDTO,
} from "@/lib/format";
import { compareStore, useStore } from "@/lib/local-store";
import { hapticImpact } from "@/lib/twa";

interface CompareDockProps {
  onOpen: () => void;
}

export function CompareDock({ onOpen }: CompareDockProps) {
  const ids = useStore(compareStore);
  if (ids.length === 0) return null;

  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-3.5 py-2 border rounded"
      style={{
        bottom: "calc(var(--fv-dock-offset, 18px) + env(safe-area-inset-bottom, 0px))",
        backgroundColor: "var(--fv-surface-elevated)",
        borderColor: "var(--fv-accent-border)",
      }}
      role="region"
      aria-label="Панель сравнения"
    >
      <span className="inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap">
        <GitCompareArrows size={15} className="fv-accent" />
        Сравнение: <strong className="font-mono">{ids.length}/{compareStore.limit}</strong>
      </span>
      <button
        type="button"
        className="fv-primary"
        style={{ minHeight: 30, paddingInline: 12, fontSize: 12 }}
        disabled={ids.length < 2}
        onClick={() => { hapticImpact("light"); onOpen(); }}
      >
        {ids.length < 2 ? "Выберите ещё" : "Сравнить"}
      </button>
      <button
        type="button"
        className="fv-icon"
        style={{ width: 28, minHeight: 28 }}
        aria-label="Очистить сравнение"
        onClick={() => compareStore.clear()}
      >
        <X size={15} />
      </button>
    </div>
  );
}

interface CompareModalProps {
  discountPct: number;
  clientMode: ClientModeConfig;
  onClose: () => void;
  onBuy: (tune: FirmwareTuneDTO) => void;
}

export function CompareModal({ discountPct, clientMode, onClose, onBuy }: CompareModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ids = useStore(compareStore);
  const [items, setItems] = useState<FirmwareTuneDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  useEffect(() => {
    if (ids.length === 0) return;
    let active = true;
    fetch(`/api/tunes/search?ids=${ids.join(",")}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => {
        if (!active) return;
        const list = (d.items as FirmwareTuneDTO[]) || [];
        // Preserve selection order
        const ordered = ids
          .map((id) => list.find((t) => t.tuneId === id))
          .filter((x): x is FirmwareTuneDTO => Boolean(x));
        setItems(ordered);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [ids]);

  const allTags = Array.from(new Set(items.flatMap((t) => t.tags)));
  const minPrice = items.length ? Math.min(...items.map((t) => t.priceRub)) : 0;

  return (
    <dialog
      ref={dialog}
      className="fv-dialog fv-scroll"
      style={{ ["--fv-dialog-w" as string]: "860px" }}
      aria-labelledby="compare-title"
      onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="px-5 pb-5 sm:px-6 sm:pb-6">
        <div className="flex items-center justify-between py-4 border-b fv-rule">
          <div className="flex items-center gap-2">
            <GitCompareArrows size={18} className="fv-accent" />
            <h2 id="compare-title" className="text-base font-semibold">
              Сравнение прошивок ({items.length})
            </h2>
          </div>
          <button type="button" className="fv-icon -mr-2" aria-label="Закрыть сравнение" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 size={22} className="animate-spin fv-accent" />
          </div>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-sm fv-muted">Список сравнения пуст.</p>
        ) : (
          <div className="overflow-x-auto fv-scroll pt-3">
            <table className="w-full text-left border-collapse text-xs min-w-[520px]">
              <thead>
                <tr className="border-b fv-rule align-top">
                  <th className="py-2.5 pr-3 w-32 fv-muted font-medium">Параметр</th>
                  {items.map((t) => {
                    const gen = catalogLabel(t.generation.split("•")[0]?.trim() || "");
                    return (
                      <th key={t.tuneId} className="py-2.5 px-3 font-semibold min-w-[160px]">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm leading-snug">
                              {t.brandName} {t.modelName}
                              {gen && gen !== "Base" ? ` (${gen})` : ""}
                            </div>
                            <div className="fv-accent font-medium text-xs mt-0.5">{t.ecuName}</div>
                          </div>
                          <button
                            type="button"
                            className="fv-muted hover:text-[var(--fv-danger-text)] p-0.5"
                            aria-label="Убрать из сравнения"
                            onClick={() => {
                              compareStore.remove(t.tuneId);
                              if (items.length <= 1) onClose();
                            }}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fv-border)]">
                <tr>
                  <td className="py-2 pr-3 fv-muted">SW</td>
                  {items.map((t) => (
                    <td key={t.tuneId} className="py-2 px-3 font-mono break-all">{t.swRaw}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 fv-muted">HW</td>
                  {items.map((t) => (
                    <td key={t.tuneId} className="py-2 px-3 font-mono break-all">{t.hwRaw}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 fv-muted">Процессор</td>
                  {items.map((t) => (
                    <td key={t.tuneId} className="py-2 px-3">{t.ecuFamily}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 fv-muted">Размер</td>
                  {items.map((t) => (
                    <td key={t.tuneId} className="py-2 px-3 font-mono">{formatBytes(t.displaySizeBytes)}</td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 fv-muted">Межкарточные нули</td>
                  {items.map((t) => (
                    <td key={t.tuneId} className="py-2 px-3 font-mono text-[var(--fv-ok-text)]">
                      {t.zeroAnalysis?.integrityPct ?? 100}% (WinOLS)
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 pr-3 fv-muted">Загрузчики</td>
                  {items.map((t) => (
                    <td key={t.tuneId} className="py-2 px-3 leading-relaxed text-[var(--fv-value)]">
                      {t.readMethods}
                    </td>
                  ))}
                </tr>
                {allTags.map((tag) => (
                  <tr key={tag}>
                    <td className="py-2 pr-3 font-medium">{tag}</td>
                    {items.map((t) => {
                      const has = t.tags.includes(tag);
                      return (
                        <td key={t.tuneId} className="py-2 px-3">
                          {has ? (
                            <span className="inline-flex items-center gap-1 text-[var(--fv-ok-text)] font-medium">
                              <Check size={14} /> Да
                            </span>
                          ) : (
                            <Minus size={14} className="fv-muted opacity-50" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {!clientMode.enabled && (
                  <tr>
                    <td className="py-2 pr-3 fv-muted">Калибровщик</td>
                    {items.map((t) => (
                      <td key={t.tuneId} className="py-2 px-3 fv-muted">{t.authorName}</td>
                    ))}
                  </tr>
                )}
                <tr>
                  <td className="pt-3 pr-3 fv-muted align-middle">Цена</td>
                  {items.map((t) => {
                    const price = clientMode.enabled
                      ? clientMode.hidePrice
                        ? "•••• ₽"
                        : formatPriceRub(computeRetailPrice(t.priceRub, clientMode))
                      : formatPriceRub(applyDiscount(t.priceRub, discountPct));
                    const isCheapest = !clientMode.enabled && items.length > 1 && t.priceRub === minPrice;
                    return (
                      <td key={t.tuneId} className="pt-3 px-3">
                        <div className="flex flex-col gap-2">
                          <div className="flex items-baseline gap-2">
                            <strong className="text-base font-bold tabular-nums">{price}</strong>
                            {isCheapest && (
                              <span className="text-[10.5px] text-[var(--fv-ok-text)]">выгоднее</span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="fv-primary w-full"
                            style={{ minHeight: 34, fontSize: 12.5 }}
                            onClick={() => { onClose(); onBuy(t); }}
                          >
                            <ShoppingCart size={14} /> Купить
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </dialog>
  );
}
