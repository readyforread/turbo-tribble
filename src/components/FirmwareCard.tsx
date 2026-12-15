"use client";

import { useMemo, useState } from "react";
import {
  CarFront, Check, Copy, Download, GitCompareArrows, ShoppingCart, Star, StickyNote,
} from "lucide-react";
import {
  applyDiscount,
  cardSummary,
  catalogLabel,
  computeRetailPrice,
  formatBytes,
  formatPriceRub,
  pluralRu,
  tuneLabel,
  type ClientModeConfig,
  type FirmwareTuneDTO,
} from "@/lib/format";
import { hapticImpact, hapticSelection } from "@/lib/twa";
import styles from "./FirmwareCard.module.css";

export interface OwnedTuneInfo {
  orderId: number;
  activeDownloadUrl: string | null;
  remainingDownloads: number;
}

export type CardActions = {
  onBuy: (tune: FirmwareTuneDTO) => void;
  onInspect?: (tune: FirmwareTuneDTO) => void;
  onCopyToast?: (label: string, tone?: "ok" | "error") => void;
  onDownloadOwned?: (info: OwnedTuneInfo, tune: FirmwareTuneDTO) => void;
  favorites?: number[];
  onToggleFavorite?: (tune: FirmwareTuneDTO) => void;
  compareIds?: number[];
  onToggleCompare?: (tune: FirmwareTuneDTO) => void;
  notes?: Record<number, string>;
  ownedMap?: Record<number, OwnedTuneInfo>;
  clientMode?: ClientModeConfig;
  discountPct?: number;
  onOpenCalibrator?: (calibratorId: number) => void;
};

type FirmwareCardProps = CardActions & { tune: FirmwareTuneDTO };

const brandMarks = new Set([
  "audi", "bmw", "ford", "geely", "haval", "hyundai", "kia", "lada",
  "mercedes", "renault", "skoda", "toyota", "volkswagen",
]);

export function BrandMark({ brand, size = "md" }: { brand: string; size?: "md" | "sm" }) {
  const mark = brand.toLowerCase().replace(/^mercedes-benz$/, "mercedes");
  return (
    <span className={styles.mark} data-brand={mark} data-size={size} aria-hidden="true">
      {brandMarks.has(mark) ? (
        <svg viewBox="0 0 40 40" fill="currentColor" focusable="false">
          <use href={`#fv-brand-${mark}`} width="40" height="40" />
        </svg>
      ) : (
        <CarFront size={size === "sm" ? 24 : 32} strokeWidth={1.5} />
      )}
    </span>
  );
}

function PriceBlock({
  priceRub,
  discountPct = 0,
  clientMode,
}: {
  priceRub: number;
  discountPct?: number;
  clientMode?: ClientModeConfig;
}) {
  if (clientMode?.enabled) {
    if (clientMode.hidePrice) {
      return <strong>•••• ₽</strong>;
    }
    const retail = computeRetailPrice(priceRub, clientMode);
    return <strong>{formatPriceRub(retail)}</strong>;
  }
  if (discountPct > 0) {
    const discounted = applyDiscount(priceRub, discountPct);
    return (
      <span className={styles.priceStack}>
        <strong>{formatPriceRub(discounted)}</strong>
        <s className={styles.oldPrice}>{formatPriceRub(priceRub)}</s>
      </span>
    );
  }
  return <strong>{formatPriceRub(priceRub)}</strong>;
}

export function FirmwareCard({
  tune, onBuy, onInspect, onCopyToast, onDownloadOwned,
  favorites, onToggleFavorite, compareIds, onToggleCompare,
  notes, ownedMap, clientMode, discountPct = 0, onOpenCalibrator,
}: FirmwareCardProps) {
  const [copied, setCopied] = useState<"SW" | "HW" | "card" | null>(null);
  const [generation, engine] = catalogLabel(tune.generation).split("•").map((s) => s.trim());
  const engineLabel = engine || tune.engineCode;
  const options = tune.tags.length ? tune.tags : [catalogLabel(tune.title)];
  const isFavorite = favorites?.includes(tune.tuneId) ?? false;
  const isCompared = compareIds?.includes(tune.tuneId) ?? false;
  const noteText = notes?.[tune.tuneId];
  const owned = ownedMap?.[tune.tuneId];
  const hasActiveDownload = Boolean(owned?.activeDownloadUrl && owned.remainingDownloads > 0);

  async function copy(field: "SW" | "HW" | "card", value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(field);
      hapticImpact("light");
      onCopyToast?.(message);
      window.setTimeout(() => {
        setCopied((prev) => (prev === field ? null : prev));
      }, 1600);
    } catch {
      onCopyToast?.("Не удалось скопировать", "error");
    }
  }

  return (
    <article
      className={styles.card}
      data-compared={isCompared || undefined}
    >
      <header className={styles.vehicle}>
        <BrandMark brand={tune.brandName} />
        <div className={styles.vehicleText}>
          <h3>
            {onInspect ? (
              <button
                type="button"
                className={styles.titleBtn}
                onClick={() => { hapticSelection(); onInspect(tune); }}
                title="Открыть паспорт прошивки"
              >
                {tune.brandName} {tune.modelName}
                {generation && generation !== "Base" && <span> ({generation})</span>}
              </button>
            ) : (
              <>
                {tune.brandName} {tune.modelName}
                {generation && generation !== "Base" && <span> ({generation})</span>}
              </>
            )}
          </h3>
          <p>
            {engineLabel && <span>{engineLabel}</span>}
            {engineLabel && <span className={styles.dot} aria-hidden="true">·</span>}
            <span className={styles.sizeInline}>{formatBytes(tune.displaySizeBytes)}</span>
            {owned && !clientMode?.enabled && (
              <>
                <span className={styles.dot} aria-hidden="true">·</span>
                <span className={styles.ownedTag}>Куплено</span>
              </>
            )}
          </p>
        </div>
      </header>

      <div className={styles.meta}>
        {noteText && !clientMode?.enabled && (
          <button
            type="button"
            className={styles.iconBtn}
            data-note="true"
            aria-label="Есть личная заметка"
            title={`Заметка: ${noteText}`}
            onClick={() => onInspect?.(tune)}
          >
            <StickyNote size={14} aria-hidden="true" />
          </button>
        )}
        {onToggleCompare && (
          <button
            type="button"
            className={styles.iconBtn}
            data-compare={isCompared || undefined}
            aria-pressed={isCompared}
            aria-label={isCompared ? "Убрать из сравнения" : "Добавить в сравнение"}
            title={isCompared ? "Убрать из сравнения" : "Сравнить (до 3)"}
            onClick={() => onToggleCompare(tune)}
          >
            <GitCompareArrows size={15} aria-hidden="true" />
          </button>
        )}
        {onToggleFavorite && (
          <button
            type="button"
            className={styles.iconBtn}
            data-active={isFavorite || undefined}
            aria-pressed={isFavorite}
            aria-label={
              isFavorite
                ? `Убрать ${tune.brandName} ${tune.modelName} из избранного`
                : `Добавить ${tune.brandName} ${tune.modelName} в избранное`
            }
            title={isFavorite ? "Убрать из избранного" : "В избранное"}
            onClick={() => onToggleFavorite(tune)}
          >
            <Star size={15} aria-hidden="true" fill={isFavorite ? "currentColor" : "none"} />
          </button>
        )}
        <button
          type="button"
          className={styles.iconBtn}
          aria-label="Скопировать данные прошивки"
          title="Скопировать строку для коллеги"
          onClick={() =>
            void copy(
              "card",
              cardSummary({
                brandName: tune.brandName,
                modelName: tune.modelName,
                generation: tune.generation,
                ecuName: tune.ecuName,
                swRaw: tune.swRaw,
                hwRaw: tune.hwRaw,
                tags: tune.tags,
                title: tune.title,
                priceRub: clientMode?.enabled && !clientMode.hidePrice
                  ? computeRetailPrice(tune.priceRub, clientMode)
                  : tune.priceRub,
                authorName: tune.authorName,
              }),
              "Данные прошивки скопированы"
            )
          }
        >
          {copied === "card" ? <Check size={14} color="var(--fv-ok-text)" /> : <Copy size={14} strokeWidth={1.7} />}
        </button>
      </div>

      <dl className={styles.identifiers}>
        <div>
          <dt>ЭБУ</dt>
          <dd className={styles.ecu} title={`${tune.ecuFamily} · ${tune.readMethods}`}>
            {onInspect ? (
              <button
                type="button"
                className={styles.ecuBtn}
                onClick={() => { hapticSelection(); onInspect(tune); }}
              >
                {tune.ecuName}
              </button>
            ) : tune.ecuName}
          </dd>
        </div>
        {(["SW", "HW"] as const).map((field) => {
          const value = field === "SW" ? tune.swRaw : tune.hwRaw;
          return (
            <div key={field}>
              <dt>{field}</dt>
              <dd>
                <button
                  type="button"
                  aria-label={`Скопировать ${field} ${value}`}
                  title={`Скопировать ${field}`}
                  onClick={() => void copy(field, value, `${field} ${value} скопирован`)}
                >
                  {value}
                  {copied === field ? (
                    <Check size={14} color="var(--fv-ok-text)" />
                  ) : (
                    <Copy size={13} strokeWidth={1.7} />
                  )}
                </button>
              </dd>
            </div>
          );
        })}
      </dl>

      <ul className={styles.options} aria-label="Модификации">
        {options.map((option) => (
          <li key={option} className={/^stage\s/i.test(option) ? styles.stage : undefined}>
            {option}
          </li>
        ))}
      </ul>

      <div
        className={styles.zeroPill}
        title={tune.zeroAnalysis?.technicalNote || "Проверка межкарточных нулей"}
      >
        <span className={styles.zeroDot} />
        <span>Межкарточные нули: <strong>{tune.zeroAnalysis?.integrityPct ?? 100}%</strong> интактны (WinOLS)</span>
      </div>

      <div
        className={styles.zeroPill}
        title={tune.zeroAnalysis?.technicalNote || "Проверка межкарточных нулей"}
      >
        <span className={styles.zeroDot} />
        <span>Межкарточные нули: <strong>{tune.zeroAnalysis?.integrityPct ?? 100}%</strong> интактны (WinOLS)</span>
      </div>

      <footer className={styles.offer}>
        <PriceBlock priceRub={tune.priceRub} discountPct={discountPct} clientMode={clientMode} />
        {hasActiveDownload && owned && onDownloadOwned && !clientMode?.enabled ? (
          <button
            className="fv-secondary"
            type="button"
            onClick={() => {
              hapticImpact("light");
              onDownloadOwned(owned, tune);
            }}
          >
            <Download size={15} strokeWidth={2} aria-hidden="true" />
            Скачать
          </button>
        ) : (
          <button
            className="fv-primary"
            type="button"
            onClick={() => {
              hapticImpact("medium");
              onBuy(tune);
            }}
          >
            <ShoppingCart size={15} strokeWidth={2} aria-hidden="true" />
            Купить
          </button>
        )}
        <small>
          {clientMode?.enabled ? (
            "Стоимость под ключ"
          ) : onOpenCalibrator && tune.calibratorId ? (
            <>
              Калибровщик:{" "}
              <button
                type="button"
                className={styles.calibratorLink}
                onClick={() => onOpenCalibrator(tune.calibratorId as number)}
                title="Профиль калибровщика"
              >
                {tune.authorName}
              </button>
            </>
          ) : (
            `Калибровщик: ${tune.authorName}`
          )}
        </small>
      </footer>
    </article>
  );
}

/** Grouped-by-stock card: all packages for one SW in a single switchable card. */
function StockGroupCard({
  group,
  ...actions
}: CardActions & { group: FirmwareTuneDTO[] }) {
  const sorted = useMemo(
    () => [...group].sort((a, b) => a.priceRub - b.priceRub),
    [group]
  );
  const [selectedId, setSelectedId] = useState<number>(sorted[0].tuneId);
  const [copied, setCopied] = useState<"SW" | "HW" | null>(null);
  const active = sorted.find((t) => t.tuneId === selectedId) ?? sorted[0];
  const [generation, engine] = catalogLabel(active.generation).split("•").map((s) => s.trim());
  const engineLabel = engine || active.engineCode;
  const owned = actions.ownedMap?.[active.tuneId];
  const hasActiveDownload = Boolean(owned?.activeDownloadUrl && owned.remainingDownloads > 0);

  async function copy(field: "SW" | "HW", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(field);
      hapticImpact("light");
      actions.onCopyToast?.(`${field} ${value} скопирован`);
      window.setTimeout(() => setCopied((p) => (p === field ? null : p)), 1500);
    } catch {
      actions.onCopyToast?.("Не удалось скопировать", "error");
    }
  }

  return (
    <article className={`${styles.card} ${styles.groupCard}`}>
      <header className={styles.vehicle}>
        <BrandMark brand={active.brandName} />
        <div className={styles.vehicleText}>
          <h3>
            <button
              type="button"
              className={styles.titleBtn}
              onClick={() => { hapticSelection(); actions.onInspect?.(active); }}
            >
              {active.brandName} {active.modelName}
              {generation && generation !== "Base" && <span> ({generation})</span>}
            </button>
          </h3>
          <p>
            {engineLabel && <span>{engineLabel}</span>}
            {engineLabel && <span className={styles.dot}>·</span>}
            <span className={styles.sizeInline}>{formatBytes(active.displaySizeBytes)}</span>
          </p>
        </div>
      </header>

      <div className={styles.meta}>
        <span className={styles.variantCount}>
          {sorted.length} {pluralRu(sorted.length, "вариант", "варианта", "вариантов")}
        </span>
      </div>

      <dl className={styles.identifiers}>
        <div>
          <dt>ЭБУ</dt>
          <dd className={styles.ecu}>{active.ecuName}</dd>
        </div>
        {(["SW", "HW"] as const).map((field) => {
          const value = field === "SW" ? active.swRaw : active.hwRaw;
          return (
            <div key={field}>
              <dt>{field}</dt>
              <dd>
                <button type="button" onClick={() => void copy(field, value)}>
                  {value}
                  {copied === field ? <Check size={14} color="var(--fv-ok-text)" /> : <Copy size={13} strokeWidth={1.7} />}
                </button>
              </dd>
            </div>
          );
        })}
      </dl>

      <div className={styles.packageList} role="radiogroup" aria-label={`Варианты для SW ${active.swRaw}`}>
        {sorted.map((variant) => {
          const checked = variant.tuneId === active.tuneId;
          const vPrice = actions.clientMode?.enabled
            ? actions.clientMode.hidePrice
              ? "•••• ₽"
              : formatPriceRub(computeRetailPrice(variant.priceRub, actions.clientMode))
            : formatPriceRub(applyDiscount(variant.priceRub, actions.discountPct ?? 0));
          return (
            <button
              key={variant.tuneId}
              type="button"
              role="radio"
              aria-checked={checked}
              className={styles.packageRow}
              onClick={() => { setSelectedId(variant.tuneId); hapticSelection(); }}
            >
              <span className={styles.radioDot} aria-hidden="true" />
              <span className={styles.packageName}>{tuneLabel(variant)}</span>
              <span className={styles.packagePrice}>{vPrice}</span>
            </button>
          );
        })}
      </div>

      <footer className={styles.offer}>
        <PriceBlock
          priceRub={active.priceRub}
          discountPct={actions.discountPct}
          clientMode={actions.clientMode}
        />
        {hasActiveDownload && owned && actions.onDownloadOwned && !actions.clientMode?.enabled ? (
          <button
            className="fv-secondary"
            type="button"
            onClick={() => actions.onDownloadOwned?.(owned, active)}
          >
            <Download size={15} strokeWidth={2} aria-hidden="true" />
            Скачать
          </button>
        ) : (
          <button
            className="fv-primary"
            type="button"
            onClick={() => { hapticImpact("medium"); actions.onBuy(active); }}
          >
            <ShoppingCart size={15} strokeWidth={2} aria-hidden="true" />
            Купить
          </button>
        )}
        <small>
          {actions.clientMode?.enabled ? (
            "Стоимость под ключ"
          ) : actions.onOpenCalibrator && active.calibratorId ? (
            <>
              Калибровщик:{" "}
              <button
                type="button"
                className={styles.calibratorLink}
                onClick={() => actions.onOpenCalibrator?.(active.calibratorId as number)}
                title="Профиль калибровщика"
              >
                {active.authorName}
              </button>
            </>
          ) : (
            `Калибровщик: ${active.authorName}`
          )}
        </small>
      </footer>
    </article>
  );
}

export function FirmwareGrid({
  items,
  view = "grid",
  ...actions
}: CardActions & { items: FirmwareTuneDTO[]; view?: "grid" | "list" | "stocks" }) {
  const groups = useMemo(() => {
    if (view !== "stocks") return [];
    const map = new Map<number, FirmwareTuneDTO[]>();
    for (const item of items) {
      const list = map.get(item.stockId);
      if (list) list.push(item);
      else map.set(item.stockId, [item]);
    }
    return Array.from(map.values());
  }, [items, view]);

  if (view === "stocks") {
    return (
      <div className={styles.results} data-view="stocks">
        {groups.map((group) => (
          <StockGroupCard key={group[0].stockId} group={group} {...actions} />
        ))}
      </div>
    );
  }

  return (
    <div className={styles.results} data-view={view}>
      {items.map((tune) => (
        <FirmwareCard key={tune.tuneId} tune={tune} {...actions} />
      ))}
    </div>
  );
}
