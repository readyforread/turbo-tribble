"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Ban, Check, CheckCircle2, Clock, Copy, CreditCard, Download, FileSpreadsheet,
  FileText, Loader2, Paperclip, Pencil, RefreshCw, RotateCcw, Search,
  ShoppingBag, Trash2, X,
} from "lucide-react";
import {
  catalogLabel,
  formatBytes,
  formatDateTimeRu,
  formatPriceRub,
  formatRemainingTime,
  LOYALTY_TIERS,
  pluralRu,
  tuneLabel,
  type CustomRequestDTO,
  type LoyaltySummary,
  type OrderDTO,
} from "@/lib/format";
import { triggerProtectedDownload } from "@/lib/download-client";
import { getTelegramHeaders, hapticImpact, hapticNotify } from "@/lib/twa";

interface PurchasesViewProps {
  orders: OrderDTO[];
  requests: CustomRequestDTO[];
  loyalty: LoyaltySummary | null;
  loading: boolean;
  onRefresh: () => void;
  onResumeOrder: (order: OrderDTO) => void;
  onRebuyTune: (tuneId: number) => void;
  onToast: (msg: string, tone?: "ok" | "error") => void;
  onGoSearch: () => void;
}

const REQUEST_STATUS_MAP: Record<
  string,
  { label: string; bg: string; border: string; color: string }
> = {
  new: {
    label: "В очереди",
    bg: "var(--fv-accent-soft)",
    border: "var(--fv-accent-border)",
    color: "var(--fv-accent-text)",
  },
  reviewed: {
    label: "Просмотрено",
    bg: "var(--fv-warn-bg)",
    border: "var(--fv-warn-border)",
    color: "var(--fv-warn-text)",
  },
  added_to_base: {
    label: "Добавлено в базу",
    bg: "var(--fv-ok-bg)",
    border: "var(--fv-ok-border)",
    color: "var(--fv-ok-text)",
  },
  archived: {
    label: "Архив",
    bg: "var(--fv-surface-elevated)",
    border: "var(--fv-border-strong)",
    color: "var(--tg-theme-hint-color)",
  },
};

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? "");
  if (/[",\r\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function PurchasesView({
  orders,
  requests,
  loyalty,
  loading,
  onRefresh,
  onResumeOrder,
  onRebuyTune,
  onToast,
  onGoSearch,
}: PurchasesViewProps) {
  const [subTab, setSubTab] = useState<"orders" | "requests">("orders");
  const [filterText, setFilterText] = useState("");
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNoteId, setSavingNoteId] = useState<number | null>(null);
  const [cancelingId, setCancelingId] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [goneAlertByOrder, setGoneAlertByOrder] = useState<Record<number, string>>({});

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const filteredOrders = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) =>
      [
        String(o.invId),
        o.tune.vehicleLabel,
        o.tune.ecuName,
        o.tune.swRaw,
        o.tune.hwRaw,
        tuneLabel(o.tune),
        o.clientNote ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [orders, filterText]);

  const urgentCount = useMemo(
    () =>
      orders.filter((o) => {
        const dt = o.downloadToken;
        if (!dt || !dt.isAvailable) return false;
        const diff = new Date(dt.expiresAt).getTime() - nowMs;
        return diff > 0 && diff < 6 * 60 * 60 * 1000;
      }).length,
    [orders, nowMs]
  );

  const handleDownload = async (order: OrderDTO) => {
    if (!order.downloadToken) return;
    setDownloadingId(order.id);
    setGoneAlertByOrder((prev) => {
      const next = { ...prev };
      delete next[order.id];
      return next;
    });
    hapticImpact("light");

    try {
      const res = await triggerProtectedDownload(
        order.downloadToken.downloadUrl,
        order.tune.fileName
      );
      if (!res.ok) {
        const msg = res.error || "Не удалось скачать файл";
        setGoneAlertByOrder((prev) => ({ ...prev, [order.id]: msg }));
        onToast(msg, "error");
        hapticNotify("error");
      } else {
        onToast(`Файл скачан. Осталось попыток: ${res.remaining ?? 0}`, "ok");
        hapticNotify("success");
      }
      onRefresh();
    } catch {
      onToast("Ошибка сети при скачивании файла", "error");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSaveNote = async (orderId: number) => {
    setSavingNoteId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...getTelegramHeaders() },
        body: JSON.stringify({ clientNote: noteDraft }),
      });
      if (!res.ok) throw new Error();
      setEditingNoteId(null);
      hapticImpact("light");
      onToast("Заметка к заказу сохранена", "ok");
      onRefresh();
    } catch {
      onToast("Не удалось сохранить заметку", "error");
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleCancelPending = async (order: OrderDTO) => {
    setCancelingId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "DELETE",
        headers: getTelegramHeaders(),
      });
      if (!res.ok) throw new Error();
      onToast(`Заказ #${order.invId} отменён`, "ok");
      onRefresh();
    } catch {
      onToast("Не удалось отменить заказ", "error");
    } finally {
      setCancelingId(null);
    }
  };

  const handleCopyLink = async (order: OrderDTO) => {
    if (!order.downloadToken) return;
    try {
      const url = `${window.location.origin}${order.downloadToken.downloadUrl}`;
      await navigator.clipboard.writeText(url);
      hapticImpact("light");
      onToast("Ссылка на скачивание скопирована", "ok");
    } catch {
      onToast("Не удалось скопировать ссылку", "error");
    }
  };

  const handleExportCsv = () => {
    const paid = orders.filter((o) => o.status === "paid");
    if (paid.length === 0) {
      onToast("Нет оплаченных заказов для выгрузки", "error");
      return;
    }
    const header = ["Дата", "Заказ", "Автомобиль", "ЭБУ", "SW", "HW", "Модификации", "Сумма (₽)", "Скидка (%)", "Заметка / клиент"];
    const rows = paid.map((o) => [
      formatDateTimeRu(o.paidAt || o.createdAt),
      `#${o.invId}`,
      catalogLabel(o.tune.vehicleLabel),
      o.tune.ecuName,
      o.tune.swRaw,
      o.tune.hwRaw,
      tuneLabel(o.tune),
      o.amountRub,
      o.discountPct || 0,
      o.clientNote || "",
    ]);
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(csvEscape).join(";")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `flashvault-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    onToast(`Выгружено ${paid.length} ${pluralRu(paid.length, "заказ", "заказа", "заказов")} в CSV`, "ok");
  };

  return (
    <section className="space-y-4">
      {/* Partner tier & accounting summary */}
      {loyalty && (
        <div className="fv-panel p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider fv-muted">
                  Уровень аккаунта
                </span>
                <span
                  className="px-2 py-0.5 text-[11.5px] font-semibold rounded border"
                  style={{
                    backgroundColor: loyalty.tier.discountPct > 0 ? "var(--fv-accent-soft)" : "var(--fv-surface-input)",
                    borderColor: loyalty.tier.discountPct > 0 ? "var(--fv-accent-border)" : "var(--fv-border-strong)",
                    color: loyalty.tier.discountPct > 0 ? "var(--fv-accent-text)" : "var(--fv-value)",
                  }}
                >
                  {loyalty.tier.name}
                  {loyalty.tier.discountPct > 0 ? ` · −${loyalty.tier.discountPct}%` : ""}
                </span>
              </div>
              <p className="text-xs fv-muted mt-1">
                Куплено {loyalty.paidCount} {pluralRu(loyalty.paidCount, "файл", "файла", "файлов")} на{" "}
                <span className="font-mono text-[var(--fv-value)]">{formatPriceRub(loyalty.totalSpentRub)}</span>
                {loyalty.nextTier
                  ? ` · до уровня «${loyalty.nextTier.name}» (−${loyalty.nextTier.discountPct}%) ещё ${formatPriceRub(loyalty.remainingToNextRub)}`
                  : " · максимальная постоянная скидка"}
              </p>
            </div>

            <button
              type="button"
              className="fv-secondary shrink-0"
              style={{ minHeight: 34, paddingInline: 12, fontSize: 12.5 }}
              onClick={handleExportCsv}
              title="Выгрузить оплаченные заказы для учёта (Excel / CSV)"
            >
              <FileSpreadsheet size={15} /> Экспорт CSV
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="h-1.5 w-full rounded overflow-hidden bg-[var(--fv-surface-input)] border fv-rule">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${loyalty.progressPct}%`,
                  backgroundColor: "var(--tg-theme-button-color)",
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[10.5px] font-mono fv-muted">
              {LOYALTY_TIERS.map((t) => (
                <span
                  key={t.id}
                  style={t.id === loyalty.tier.id ? { color: "var(--fv-accent-text)", fontWeight: 600 } : undefined}
                >
                  {t.name} {t.discountPct > 0 ? `−${t.discountPct}%` : "0%"}
                  {t.minAmountRub > 0 ? ` · от ${formatPriceRub(t.minAmountRub)}` : ""}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {urgentCount > 0 && subTab === "orders" && (
        <div
          className="flex items-center gap-2 px-3.5 py-2.5 text-xs rounded border-l-2"
          style={{
            backgroundColor: "var(--fv-warn-bg)",
            borderLeftColor: "var(--fv-warn-text)",
            color: "var(--fv-warn-text)",
          }}
        >
          <Clock size={14} className="shrink-0" />
          <span>
            У {urgentCount} {pluralRu(urgentCount, "файла", "файлов", "файлов")} ссылка истекает менее чем через 6 часов — скачайте заранее.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="inline-flex rounded p-0.5 border"
          style={{
            backgroundColor: "var(--tg-theme-secondary-bg-color)",
            borderColor: "var(--fv-border)",
          }}
        >
          <button
            type="button"
            onClick={() => setSubTab("orders")}
            className="rounded px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap"
            style={{
              backgroundColor: subTab === "orders" ? "var(--fv-accent-soft)" : "transparent",
              color: subTab === "orders" ? "var(--fv-accent-text)" : "var(--tg-theme-hint-color)",
            }}
          >
            Мои покупки ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("requests")}
            className="rounded px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap"
            style={{
              backgroundColor: subTab === "requests" ? "var(--fv-accent-soft)" : "transparent",
              color: subTab === "requests" ? "var(--fv-accent-text)" : "var(--tg-theme-hint-color)",
            }}
          >
            Запросы ({requests.length})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end min-w-0">
          {subTab === "orders" && orders.length > 0 && (
            <div className="relative flex-1 sm:w-64 min-w-[160px]">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 fv-muted pointer-events-none" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Поиск: №, SW, госномер…"
                aria-label="Поиск по покупкам"
                className="w-full h-9 pl-8 pr-7 rounded border text-xs outline-none bg-[var(--tg-theme-secondary-bg-color)] border-[var(--fv-border-strong)] focus:border-[var(--fv-accent-text)]"
              />
              {filterText && (
                <button
                  type="button"
                  aria-label="Очистить поиск покупок"
                  onClick={() => setFilterText("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 fv-muted hover:text-[var(--tg-theme-text-color)]"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => { hapticImpact("light"); onRefresh(); }}
            className="w-9 h-9 rounded border flex items-center justify-center shrink-0 hover:border-[var(--fv-border-hover)]"
            style={{
              backgroundColor: "var(--tg-theme-secondary-bg-color)",
              borderColor: "var(--fv-border)",
              color: "var(--tg-theme-hint-color)",
            }}
            aria-label="Обновить список"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {subTab === "orders" ? (
        orders.length === 0 ? (
          <div className="fv-panel p-8 text-center space-y-3">
            <ShoppingBag className="w-10 h-10 mx-auto opacity-50 fv-muted" />
            <div className="text-sm font-semibold">Пока нет оплаченных прошивок</div>
            <p className="text-xs max-w-xs mx-auto fv-muted">
              Ссылку на файл вы получите здесь и в чате с ботом. Она действует 24 часа и рассчитана на 2 скачивания.
            </p>
            <button type="button" onClick={onGoSearch} className="fv-primary" style={{ minHeight: 38, fontSize: 13 }}>
              Перейти к поиску
            </button>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="fv-panel p-8 text-center text-xs fv-muted">
            По запросу «{filterText}» заказы не найдены.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2 items-start">
            {filteredOrders.map((order) => {
              const dt = order.downloadToken;
              const remTime = dt ? formatRemainingTime(dt.expiresAt, nowMs) : null;
              const canDownload = Boolean(
                order.status === "paid" && dt && !remTime?.isExpired && dt.remainingDownloads > 0
              );
              const pct = dt ? Math.round((dt.remainingDownloads / dt.maxDownloads) * 100) : 0;
              const goneMsg = goneAlertByOrder[order.id];
              const isEditing = editingNoteId === order.id;

              return (
                <article
                  key={order.id}
                  className="fv-panel overflow-hidden"
                  style={canDownload ? { borderColor: "var(--fv-ok-border)" } : undefined}
                >
                  <div className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold">Заказ #{order.invId}</span>
                          {order.status === "paid" ? (
                            <span
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium border"
                              style={{
                                backgroundColor: "var(--fv-ok-bg)",
                                borderColor: "var(--fv-ok-border)",
                                color: "var(--fv-ok-text)",
                              }}
                            >
                              <CheckCircle2 className="w-3 h-3" /> Оплачен
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium border"
                              style={{
                                backgroundColor: "var(--fv-warn-bg)",
                                borderColor: "var(--fv-warn-border)",
                                color: "var(--fv-warn-text)",
                              }}
                            >
                              <Clock className="w-3 h-3" /> Ожидает оплаты
                            </span>
                          )}
                          {order.discountPct > 0 && (
                            <span className="text-[10.5px] font-mono fv-accent">−{order.discountPct}%</span>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold mt-1.5">
                          {catalogLabel(order.tune.vehicleLabel)} · {order.tune.ecuName}
                        </h3>
                        <p className="text-xs mt-1 leading-relaxed break-words fv-muted">
                          <span className="font-mono text-[var(--fv-value)]">SW {order.tune.swRaw}</span> ·{" "}
                          {tuneLabel(order.tune)} · {formatBytes(order.tune.displaySizeBytes)}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-lg font-semibold tracking-tight tabular-nums">
                          {formatPriceRub(order.amountRub)}
                        </div>
                        <div className="text-[10.5px] mt-0.5 fv-muted font-mono">
                          {formatDateTimeRu(order.createdAt)}
                        </div>
                      </div>
                    </div>

                    {/* Workshop logbook note (client / plate / VIN) */}
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleSaveNote(order.id);
                            if (e.key === "Escape") setEditingNoteId(null);
                          }}
                          maxLength={240}
                          autoFocus
                          placeholder="Госномер, клиент, VIN или комментарий…"
                          className="flex-1 h-8 px-2.5 rounded border text-xs outline-none bg-[var(--fv-surface-input)] border-[var(--fv-accent-border)]"
                        />
                        <button
                          type="button"
                          disabled={savingNoteId === order.id}
                          onClick={() => void handleSaveNote(order.id)}
                          className="h-8 px-2.5 rounded text-xs font-medium bg-[var(--fv-accent-soft)] fv-accent border border-[var(--fv-accent-border)]"
                          aria-label="Сохранить заметку"
                        >
                          {savingNoteId === order.id ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingNoteId(null)}
                          className="h-8 px-2 rounded text-xs fv-muted border fv-rule"
                          aria-label="Отменить редактирование"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteId(order.id);
                          setNoteDraft(order.clientNote ?? "");
                        }}
                        className="inline-flex items-center gap-1.5 text-xs text-left max-w-full hover:text-[var(--fv-accent-text)] transition-colors"
                        style={{ color: order.clientNote ? "var(--fv-value)" : "var(--tg-theme-hint-color)" }}
                      >
                        <Pencil size={12} className="shrink-0 opacity-70" />
                        <span className="truncate">
                          {order.clientNote || "Добавить заметку (клиент, госномер, VIN)"}
                        </span>
                      </button>
                    )}

                    {dt && (
                      <div
                        className="rounded border p-2.5 space-y-1.5"
                        style={{ backgroundColor: "var(--fv-surface-input)", borderColor: "var(--fv-border)" }}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium font-mono">
                            Попыток: {dt.remainingDownloads} из {dt.maxDownloads}
                          </span>
                          <span
                            className="inline-flex items-center gap-1 font-mono text-[11px]"
                            style={{
                              color: remTime?.isExpired
                                ? "var(--fv-danger-text)"
                                : remTime?.isUrgent
                                  ? "var(--fv-warn-text)"
                                  : "var(--tg-theme-hint-color)",
                            }}
                          >
                            <Clock className="w-3 h-3" />
                            {remTime?.label}
                          </span>
                        </div>
                        <div className="h-1 w-full rounded overflow-hidden bg-[var(--fv-border-strong)]">
                          <div
                            className="h-full transition-all duration-300"
                            style={{
                              width: `${canDownload ? pct : 0}%`,
                              backgroundColor: canDownload ? "var(--fv-ok-text)" : "var(--fv-danger-text)",
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {goneMsg && <div className="fv-error">{goneMsg}</div>}

                    {order.status === "pending" ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onResumeOrder(order)}
                          className="fv-primary flex-1"
                          style={{ minHeight: 38, fontSize: 13 }}
                        >
                          <CreditCard className="w-4 h-4" />
                          <span>Оплатить</span>
                        </button>
                        <button
                          type="button"
                          disabled={cancelingId === order.id}
                          onClick={() => void handleCancelPending(order)}
                          className="fv-secondary"
                          style={{ minHeight: 38, paddingInline: 12, fontSize: 12.5, color: "var(--fv-danger-text)" }}
                          title="Отменить неоплаченный заказ"
                          aria-label="Отменить заказ"
                        >
                          {cancelingId === order.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        </button>
                      </div>
                    ) : canDownload ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={downloadingId === order.id}
                          onClick={() => void handleDownload(order)}
                          className="fv-primary flex-1"
                          style={{ minHeight: 38, fontSize: 13 }}
                        >
                          {downloadingId === order.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                          <span>Скачать (осталось: {dt?.remainingDownloads ?? 0})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyLink(order)}
                          className="fv-secondary"
                          style={{ minHeight: 38, paddingInline: 12 }}
                          title="Скопировать прямую ссылку"
                          aria-label="Скопировать ссылку на скачивание"
                        >
                          <Copy size={14} />
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--fv-danger-text)]">
                          <Ban className="w-3.5 h-3.5" />
                          {remTime?.isExpired ? "Срок ссылки истёк" : "Лимит скачиваний исчерпан"}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRebuyTune(order.tune.id)}
                          className="inline-flex items-center gap-1.5 rounded border fv-rule px-2.5 py-1 text-xs font-medium hover:border-[var(--fv-border-hover)]"
                        >
                          <RotateCcw size={12} /> Купить снова
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    className="px-4 py-1.5 border-t text-[11px] fv-muted"
                    style={{ borderColor: "var(--fv-border)", backgroundColor: "var(--fv-surface-elevated)" }}
                  >
                    Калибровщик: {order.tune.authorName}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : requests.length === 0 ? (
        <div className="fv-panel p-8 text-center space-y-2">
          <FileText className="w-10 h-10 mx-auto opacity-50 fv-muted" />
          <div className="text-sm font-semibold">Заявок пока нет</div>
          <p className="text-xs max-w-xs mx-auto fv-muted">
            Если редкого софта не окажется в каталоге, вы сможете бесплатно отправить сток на пополнение архива.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          {requests.map((req) => {
            const st = REQUEST_STATUS_MAP[req.status] || REQUEST_STATUS_MAP.new;
            return (
              <div key={req.id} className="fv-panel p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold">Запрос #{req.id}</span>
                      <span
                        className="rounded border px-1.5 py-0.5 text-[11px] font-medium"
                        style={{ backgroundColor: st.bg, borderColor: st.border, color: st.color }}
                      >
                        {st.label}
                      </span>
                    </div>
                    <div className="text-sm font-medium mt-1">
                      {req.vehicleInfo || "Автомобиль не указан"}
                    </div>
                  </div>
                  <span className="text-[10.5px] shrink-0 fv-muted font-mono">
                    {formatDateTimeRu(req.createdAt)}
                  </span>
                </div>

                {(req.swQuery || req.hwQuery) && (
                  <div className="text-xs font-mono fv-accent">
                    {req.swQuery ? `SW: ${req.swQuery}` : ""}
                    {req.swQuery && req.hwQuery ? " · " : ""}
                    {req.hwQuery ? `HW: ${req.hwQuery}` : ""}
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {req.requestedOptions.map((opt) => (
                    <span
                      key={opt}
                      className="rounded border px-2 py-0.5 text-[11px] bg-[var(--fv-surface-input)] border-[var(--fv-border-strong)]"
                    >
                      {opt}
                    </span>
                  ))}
                </div>

                {req.fileName && (
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-mono rounded px-2.5 py-1 border fv-rule bg-[var(--fv-surface-input)] fv-muted max-w-full">
                    <Paperclip className="w-3 h-3 shrink-0" />
                    <span className="truncate">{req.fileName}</span>
                    {req.fileSizeBytes ? <span className="shrink-0">({formatBytes(req.fileSizeBytes)})</span> : null}
                  </div>
                )}

                {req.comment && <p className="text-xs leading-relaxed fv-muted">{req.comment}</p>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
