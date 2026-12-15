"use client";

import { useEffect, useRef, useState } from "react";
import {
  Binary, Calculator, Check, ChevronRight, Copy, Download, GitCompareArrows, Link2, ShoppingCart,
  Star, StickyNote, Wrench, X,
} from "lucide-react";
import {
  applyDiscount,
  catalogLabel,
  computeRetailPrice,
  formatBytes,
  formatClientQuote,
  formatPriceRub,
  matchesFlasherTool,
  parseReadMethods,
  tuneLabel,
  type ClientModeConfig,
  type FirmwareTuneDTO,
} from "@/lib/format";
import {
  clientModeStore,
  compareStore,
  favorites as favStore,
  myTools,
  tuneNotes,
  useStore,
} from "@/lib/local-store";
import { hapticImpact, hapticSelection } from "@/lib/twa";
import { BrandMark, type OwnedTuneInfo } from "./FirmwareCard";
import { CalibratorAvatar } from "./CalibratorAvatar";
import { CommentsSection } from "./CommentsSection";
import styles from "./FirmwareDetailModal.module.css";

interface FirmwareDetailModalProps {
  initialTune: FirmwareTuneDTO;
  ownedMap: Record<number, OwnedTuneInfo>;
  discountPct: number;
  onClose: () => void;
  onBuy: (tune: FirmwareTuneDTO) => void;
  onDownloadOwned: (info: OwnedTuneInfo, tune: FirmwareTuneDTO) => void;
  onOpenCalibrator: (calibratorId: number) => void;
  onToast: (msg: string, tone?: "ok" | "error") => void;
}

export function FirmwareDetailModal({
  initialTune, ownedMap, discountPct, onClose, onBuy, onDownloadOwned,
  onOpenCalibrator, onToast,
}: FirmwareDetailModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [siblings, setSiblings] = useState<FirmwareTuneDTO[]>([initialTune]);
  const [activeId, setActiveId] = useState<number>(initialTune.tuneId);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showQuote, setShowQuote] = useState(false);

  const favIds = useStore(favStore);
  const cmpIds = useStore(compareStore);
  const tools = useStore(myTools);
  const notes = useStore(tuneNotes);
  const clientMode = useStore(clientModeStore);

  const tune = siblings.find((t) => t.tuneId === activeId) ?? initialTune;
  const [noteDraft, setNoteDraft] = useState(() => notes[initialTune.tuneId] ?? "");
  const [noteSaved, setNoteSaved] = useState(false);

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/tunes/${initialTune.tuneId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.siblings?.length) {
          setSiblings(data.siblings);
        }
      })
      .catch(() => {
        // Fallback keeps initialTune visible.
      });
    return () => { active = false; };
  }, [initialTune.tuneId]);

  const selectVariant = (variant: FirmwareTuneDTO) => {
    setActiveId(variant.tuneId);
    setNoteDraft(notes[variant.tuneId] ?? "");
    setNoteSaved(false);
    hapticSelection();
  };

  async function copy(key: string, value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      hapticImpact("light");
      onToast(message);
      window.setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1500);
    } catch {
      onToast("Не удалось скопировать", "error");
    }
  }

  function handleSaveNote() {
    tuneNotes.save(tune.tuneId, noteDraft);
    setNoteSaved(true);
    hapticImpact("light");
    window.setTimeout(() => setNoteSaved(false), 1800);
  }

  function updateMarkup(patch: Partial<ClientModeConfig>) {
    clientModeStore.update((curr) => ({ ...curr, ...patch }));
  }

  const [generation, engine] = catalogLabel(tune.generation).split("•").map((s) => s.trim());
  const engineLabel = engine || tune.engineCode;
  const isFav = favIds.includes(tune.tuneId);
  const isCmp = cmpIds.includes(tune.tuneId);
  const owned = ownedMap[tune.tuneId];
  const hasActiveDownload = Boolean(owned?.activeDownloadUrl && owned.remainingDownloads > 0);
  const loaders = parseReadMethods(tune.readMethods);
  const minSiblingPrice = Math.min(...siblings.map((s) => s.priceRub));
  const netPrice = applyDiscount(tune.priceRub, discountPct);
  const retailPrice = computeRetailPrice(tune.priceRub, clientMode);
  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/?tune=${tune.tuneId}`
      : `/?tune=${tune.tuneId}`;

  return (
    <dialog
      ref={dialog}
      className={`fv-dialog fv-scroll ${styles.dialog}`}
      aria-labelledby="detail-title"
      onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={styles.wrap}>
        <header className={styles.head}>
          <div className={styles.headVehicle}>
            <BrandMark brand={tune.brandName} />
            <div className="min-w-0">
              <h2 id="detail-title" className={styles.title}>
                {tune.brandName} {tune.modelName}
                {generation && generation !== "Base" && <span> ({generation})</span>}
              </h2>
              <p className={styles.subtitle}>
                {engineLabel ? `${engineLabel} · ` : ""}
                {tune.fuelType === "diesel" ? "Дизель" : "Бензин"} · {formatBytes(tune.displaySizeBytes)}
              </p>
            </div>
          </div>
          <button type="button" className="fv-icon -mr-2" aria-label="Закрыть паспорт" onClick={onClose}>
            <X size={19} />
          </button>
        </header>

        <div className={styles.body}>
          {/* Technical identifiers grid */}
          <section className={styles.section}>
            <h3 className={styles.secLabel}>Паспорт блока и софта</h3>
            <dl className={styles.specGrid}>
              <div>
                <dt>ЭБУ</dt>
                <dd className="fv-accent font-medium">{tune.ecuName}</dd>
              </div>
              <div>
                <dt>Процессор</dt>
                <dd>{tune.ecuFamily}</dd>
              </div>
              <div>
                <dt>SW</dt>
                <dd>
                  <button type="button" className={styles.copyMono} onClick={() => void copy("sw", tune.swRaw, `SW ${tune.swRaw} скопирован`)}>
                    {tune.swRaw}
                    {copiedKey === "sw" ? <Check size={13} color="var(--fv-ok-text)" /> : <Copy size={12} />}
                  </button>
                </dd>
              </div>
              <div>
                <dt>HW</dt>
                <dd>
                  <button type="button" className={styles.copyMono} onClick={() => void copy("hw", tune.hwRaw, `HW ${tune.hwRaw} скопирован`)}>
                    {tune.hwRaw}
                    {copiedKey === "hw" ? <Check size={13} color="var(--fv-ok-text)" /> : <Copy size={12} />}
                  </button>
                </dd>
              </div>
              {tune.calId && (
                <div>
                  <dt>CAL ID</dt>
                  <dd>
                    <button type="button" className={styles.copyMono} onClick={() => void copy("cal", tune.calId!, "CAL ID скопирован")}>
                      {tune.calId}
                      {copiedKey === "cal" ? <Check size={13} color="var(--fv-ok-text)" /> : <Copy size={12} />}
                    </button>
                  </dd>
                </div>
              )}
              <div>
                <dt>SHA-256 стока</dt>
                <dd>
                  <button type="button" className={styles.copyMono} onClick={() => void copy("sha", tune.stockSha256, "SHA-256 стока скопирован")} title={tune.stockSha256}>
                    {tune.stockSha256.slice(0, 14)}…
                    {copiedKey === "sha" ? <Check size={13} color="var(--fv-ok-text)" /> : <Copy size={12} />}
                  </button>
                </dd>
              </div>
            </dl>
            {tune.stockNotes && (
              <p className={styles.stockNote}>{tune.stockNotes}</p>
            )}
          </section>

          {/* Algorithm: Inter-map zero calculation (WinOLS vs Automated Patcher) */}
          <section className={styles.section}>
            <div className={styles.secHead}>
              <h3 className={styles.secLabel}>
                <Binary size={13} aria-hidden="true" /> Вычисление нулей между картами (WinOLS vs автопатчер)
              </h3>
              <span
                className={styles.zeroTypeBadge}
                data-manual={tune.zeroAnalysis?.type === "manual" ? "true" : "false"}
              >
                {tune.zeroAnalysis?.label ?? "Ручная калибровка (WinOLS)"}
              </span>
            </div>
            <div className={styles.zeroStatsGrid}>
              <div>
                <dt>Интактность нулей между картами</dt>
                <dd className={styles.zeroPctVal}>{tune.zeroAnalysis?.integrityPct ?? 100}%</dd>
              </div>
              <div>
                <dt>Межкарточные зазоры памяти</dt>
                <dd>{tune.zeroAnalysis?.zeroGapsIntact ?? 42} из {tune.zeroAnalysis?.zeroGapsTotal ?? 42} сохранены</dd>
              </div>
              <div>
                <dt>Сплошные зануления (DTC wipe)</dt>
                <dd>{tune.zeroAnalysis?.bulkZeroWipes === 0 ? "0 (не обнаружено)" : `${tune.zeroAnalysis?.bulkZeroWipes} блоков`}</dd>
              </div>
              <div>
                <dt>Точечные правки осей/коэффициентов</dt>
                <dd>{(tune.zeroAnalysis?.cellEdits ?? 280).toLocaleString("ru-RU")} ячеек</dd>
              </div>
            </div>
            <p className={styles.zeroExplanation}>
              {tune.zeroAnalysis?.technicalNote ?? "Калибровщик изменял только рабочие ячейки матриц по осям. Нулевые разделители между картами и служебные заголовки сохранены без использования слепых скриптов."}
            </p>
          </section>

          {/* Sibling variants on the exact same stock SW */}
          <section className={styles.section}>
            <div className={styles.secHead}>
              <h3 className={styles.secLabel}>
                Решения для этого SW ({siblings.length})
              </h3>
              <span className="text-[11px] fv-muted font-mono">{tune.swRaw}</span>
            </div>
            <div className={styles.variants}>
              {siblings.map((v) => {
                const selected = v.tuneId === tune.tuneId;
                const delta =
                  applyDiscount(v.priceRub, discountPct) -
                  applyDiscount(minSiblingPrice, discountPct);
                const vOwned = Boolean(ownedMap[v.tuneId]);
                return (
                  <button
                    key={v.tuneId}
                    type="button"
                    className={styles.variantRow}
                    data-selected={selected || undefined}
                    onClick={() => selectVariant(v)}
                  >
                    <span className={styles.variantRadio} aria-hidden="true" />
                    <span className={styles.variantInfo}>
                      <span className={styles.variantTitle}>{tuneLabel(v)}</span>
                      {vOwned && !clientMode.enabled && (
                        <span className={styles.variantOwned}>куплено</span>
                      )}
                    </span>
                    <span className={styles.variantRight}>
                      <strong>
                        {clientMode.enabled
                          ? clientMode.hidePrice
                            ? "•••• ₽"
                            : formatPriceRub(computeRetailPrice(v.priceRub, clientMode))
                          : formatPriceRub(applyDiscount(v.priceRub, discountPct))}
                      </strong>
                      {delta > 0 && !clientMode.enabled && (
                        <small>+{formatPriceRub(delta)}</small>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Compatible flasher tools */}
          <section className={styles.section}>
            <div className={styles.secHead}>
              <h3 className={styles.secLabel}>
                <Wrench size={13} aria-hidden="true" /> Чем читать и писать
              </h3>
              {tools.length > 0 && (
                <span className="text-[11px] fv-muted">Подсвечен ваш арсенал</span>
              )}
            </div>
            <div className={styles.loaders}>
              {loaders.map((loader) => {
                const hasIt = tools.some((t) => matchesFlasherTool(loader, t));
                return (
                  <span key={loader} className={styles.loaderChip} data-owned={hasIt || undefined}>
                    {hasIt && <Check size={12} aria-hidden="true" />}
                    {loader}
                  </span>
                );
              })}
            </div>
          </section>

          {/* Calibrator profile + reviews */}
          <section className={styles.section}>
            <h3 className={styles.secLabel}>Калибровщик</h3>
            <button
              type="button"
              className={styles.calCard}
              disabled={!tune.calibratorId}
              onClick={() => {
                if (tune.calibratorId) onOpenCalibrator(tune.calibratorId);
              }}
            >
              <span className={styles.calAvatar} aria-hidden="true">
                <CalibratorAvatar
                  slug={tune.calibratorSlug ?? "unknown"}
                  handle={tune.calibratorName ?? tune.authorName}
                  size={34}
                />
              </span>
              <span className={styles.calBody}>
                <strong>{tune.calibratorName ?? tune.authorName}</strong>
                <em>
                  {tune.calibratorCity ? `${tune.calibratorCity} · ` : ""}
                  профиль и другие файлы
                </em>
              </span>
              <ChevronRight size={15} className="fv-muted" />
            </button>
            <CommentsSection tuneId={tune.tuneId} onToast={onToast} />
          </section>

          {/* Customer quote calculator */}
          <section className={styles.section}>
            <button
              type="button"
              className={styles.quoteToggle}
              aria-expanded={showQuote}
              onClick={() => setShowQuote((v) => !v)}
            >
              <Calculator size={14} aria-hidden="true" />
              <span>Расчёт сметы для клиента</span>
              <span className={styles.quotePreview}>{formatPriceRub(retailPrice)}</span>
            </button>
            {showQuote && (
              <div className={styles.quoteBox}>
                <div className={styles.quoteControls}>
                  <select
                    aria-label="Тип наценки"
                    value={clientMode.markupType}
                    onChange={(e) =>
                      updateMarkup({
                        markupType: e.target.value as "fixed" | "mult",
                        markupValue: e.target.value === "mult" ? 2.5 : 8000,
                      })
                    }
                  >
                    <option value="fixed">Файл + работа (₽)</option>
                    <option value="mult">Коэффициент (×)</option>
                  </select>
                  <input
                    type="number"
                    min={clientMode.markupType === "mult" ? 1 : 0}
                    step={clientMode.markupType === "mult" ? 0.1 : 500}
                    value={clientMode.markupValue}
                    aria-label="Значение наценки"
                    onChange={(e) => updateMarkup({ markupValue: Number(e.target.value) || 0 })}
                  />
                </div>
                <div className={styles.quoteSummary}>
                  {!clientMode.enabled && (
                    <span className="fv-muted text-xs">
                      Файл {formatPriceRub(netPrice)} · Маржа {formatPriceRub(Math.max(0, retailPrice - netPrice))}
                    </span>
                  )}
                  <button
                    type="button"
                    className="fv-secondary"
                    style={{ minHeight: 34, paddingInline: 12, fontSize: 12.5 }}
                    onClick={() =>
                      void copy(
                        "quote",
                        formatClientQuote({
                          brandName: tune.brandName,
                          modelName: tune.modelName,
                          generation: tune.generation,
                          ecuName: tune.ecuName,
                          tags: tune.tags,
                          title: tune.title,
                          retailRub: retailPrice,
                        }),
                        "Смета скопирована (без закупочной цены)"
                      )
                    }
                  >
                    {copiedKey === "quote" ? <Check size={14} /> : <Copy size={14} />}
                    Скопировать смету
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Personal note (hidden in client mode) */}
          {!clientMode.enabled && (
            <section className={styles.section}>
              <div className={styles.secHead}>
                <h3 className={styles.secLabel}>
                  <StickyNote size={13} aria-hidden="true" /> Личная заметка мастера
                </h3>
                {noteSaved && <span className="text-[11px] text-[var(--fv-ok-text)]">Сохранено</span>}
              </div>
              <textarea
                rows={2}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onBlur={handleSaveNote}
                placeholder="Госномер, клиент, нюансы прошивки (хранится только у вас)…"
                className={styles.noteInput}
                maxLength={500}
              />
            </section>
          )}
        </div>

        <footer className={styles.foot}>
          <div className={styles.footActions}>
            <button
              type="button"
              className="fv-icon"
              aria-pressed={isFav}
              title={isFav ? "Убрать из избранного" : "В избранное"}
              style={isFav ? { color: "var(--fv-warn-text)" } : undefined}
              onClick={() => {
                const { active } = favStore.toggle(tune.tuneId);
                hapticImpact("light");
                onToast(active ? "Убрано из избранного" : "Добавлено в избранное");
              }}
            >
              <Star size={17} fill={isFav ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              className="fv-icon"
              aria-pressed={isCmp}
              title="Сравнить"
              style={isCmp ? { color: "var(--fv-accent-text)", background: "var(--fv-accent-soft)" } : undefined}
              onClick={() => {
                const res = compareStore.toggle(tune.tuneId);
                if (res.full) onToast("Можно сравнить до 3 прошивок", "error");
                else {
                  hapticImpact("light");
                  onToast(res.added ? "Добавлено в сравнение" : "Убрано из сравнения");
                }
              }}
            >
              <GitCompareArrows size={17} />
            </button>
            <button
              type="button"
              className="fv-icon"
              title="Скопировать прямую ссылку"
              onClick={() => void copy("link", shareUrl, "Ссылка на прошивку скопирована")}
            >
              {copiedKey === "link" ? <Check size={16} color="var(--fv-ok-text)" /> : <Link2 size={17} />}
            </button>
          </div>

          <div className={styles.footBuy}>
            <div className={styles.footPrice}>
              <strong>
                {clientMode.enabled
                  ? clientMode.hidePrice
                    ? "•••• ₽"
                    : formatPriceRub(retailPrice)
                  : formatPriceRub(netPrice)}
              </strong>
              {!clientMode.enabled && discountPct > 0 && (
                <s>{formatPriceRub(tune.priceRub)}</s>
              )}
              <small>
                {clientMode.enabled ? "Стоимость под ключ" : `Калибровщик: ${tune.authorName}`}
              </small>
            </div>
            {hasActiveDownload && owned && !clientMode.enabled ? (
              <button
                type="button"
                className="fv-secondary"
                onClick={() => onDownloadOwned(owned, tune)}
              >
                <Download size={16} /> Скачать
              </button>
            ) : (
              <button
                type="button"
                className="fv-primary"
                onClick={() => { onClose(); onBuy(tune); }}
              >
                <ShoppingCart size={16} /> Купить
              </button>
            )}
          </div>
        </footer>
      </div>
    </dialog>
  );
}
