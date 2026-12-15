"use client";

import { useEffect, useRef, useState } from "react";
import {
  BadgeCheck, Clock, Copy, Loader2, MapPin, ShoppingCart, Star, Wrench, X,
} from "lucide-react";
import {
  applyDiscount,
  catalogLabel,
  computeRetailPrice,
  formatPriceRub,
  tuneLabel,
  type CalibratorSummary,
  type ClientModeConfig,
  type FirmwareTuneDTO,
} from "@/lib/format";
import { hapticImpact } from "@/lib/twa";
import { CalibratorAvatar } from "./CalibratorAvatar";
import { BrandMark } from "./FirmwareCard";
import styles from "./CalibratorModal.module.css";

interface ProfileResponse {
  calibrator: CalibratorSummary & { contact: string | null };
  tunes: FirmwareTuneDTO[];
  stats: {
    tunesCount: number;
    stocksCount: number;
    minPrice: number;
    reviewsCount: number;
    rating: number;
  };
}

interface CalibratorModalProps {
  calibratorId: number;
  discountPct: number;
  clientMode: ClientModeConfig;
  onClose: () => void;
  onBuy: (tune: FirmwareTuneDTO) => void;
  onInspect: (tune: FirmwareTuneDTO) => void;
  onToast: (msg: string, tone?: "ok" | "error") => void;
}

export function CalibratorModal({
  calibratorId, discountPct, clientMode, onClose, onBuy, onInspect, onToast,
}: CalibratorModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/calibrators/${calibratorId}`, { cache: "no-store" })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "Профиль недоступен");
        return json as ProfileResponse;
      })
      .then((json) => { if (active) setData(json); })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : "Профиль недоступен");
      });
    return () => { active = false; };
  }, [calibratorId]);

  const c = data?.calibrator;

  async function copyContact(contact: string) {
    try {
      await navigator.clipboard.writeText(contact);
      hapticImpact("light");
      onToast("Контакт калибровщика скопирован");
    } catch {
      onToast("Не удалось скопировать", "error");
    }
  }

  return (
    <dialog
      ref={dialog}
      className="fv-dialog fv-scroll"
      style={{ ["--fv-dialog-w" as string]: "640px" }}
      aria-labelledby="calibrator-title"
      onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className={styles.wrap}>
        <div className={styles.top}>
          <div className={styles.identity}>
            {c ? (
              <>
                <span className={styles.avatar} aria-hidden="true">
                  <CalibratorAvatar slug={c.slug} handle={c.fullName} size={46} />
                </span>
                <div className="min-w-0">
                  <h2 id="calibrator-title" className={styles.name}>
                    {c.fullName}
                    {c.isVerified && <BadgeCheck size={16} className={styles.checked} aria-label="Проверен" />}
                  </h2>
                  <p className={styles.meta}>
                    <MapPin size={12} aria-hidden="true" /> {c.city}
                    <span className={styles.sep}>·</span>
                    в калибровке с {c.sinceYear}
                    <span className={styles.sep}>·</span>
                    <Clock size={12} aria-hidden="true" /> ответ ~{c.responseHours} ч
                  </p>
                </div>
              </>
            ) : (
              <div className={styles.meta}>
                {error ? error : <><Loader2 size={15} className="animate-spin" /> Загружаем профиль…</>}
              </div>
            )}
          </div>
          <button type="button" className="fv-icon -mr-2" aria-label="Закрыть профиль" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {data && c && (
          <div className={styles.body}>
            <div className={styles.stats}>
              <div>
                <strong className={styles.rating}>{data.stats.rating ? data.stats.rating.toFixed(1) : "—"}</strong>
                <span className={styles.stars}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} size={11} fill={n <= Math.round(data.stats.rating) ? "currentColor" : "none"} />
                  ))}
                </span>
                <em>{data.stats.reviewsCount} отзывов</em>
              </div>
              <div><strong>{data.stats.tunesCount}</strong><em>файлов в базе</em></div>
              <div><strong>{data.stats.stocksCount}</strong><em>стоков</em></div>
              <div><strong>{formatPriceRub(applyDiscount(data.stats.minPrice, discountPct))}</strong><em>от за файл</em></div>
            </div>

            <p className={styles.bio}>{c.bio}</p>

            <div className={styles.tags}>
              {c.specialties.map((s) => (
                <span key={s} className={styles.tag}>{s}</span>
              ))}
            </div>

            <div className={styles.toolsRow}>
              <Wrench size={13} aria-hidden="true" />
              <span>{c.tools.join(" · ")}</span>
              {c.contact && (
                <button type="button" className={styles.contact} onClick={() => void copyContact(c.contact!)}>
                  <Copy size={12} /> {c.contact}
                </button>
              )}
            </div>

            <div className={styles.tunesBlock}>
              <h3 className={styles.blockTitle}>Файлы калибровщика</h3>
              <ul className={styles.tuneList}>
                {data.tunes.slice(0, 8).map((t) => {
                  const gen = catalogLabel(t.generation.split("•")[0]?.trim() || "");
                  const price = clientMode.enabled
                    ? clientMode.hidePrice ? "•••• ₽" : formatPriceRub(computeRetailPrice(t.priceRub, clientMode))
                    : formatPriceRub(applyDiscount(t.priceRub, discountPct));
                  return (
                    <li key={t.tuneId}>
                      <BrandMark brand={t.brandName} size="sm" />
                      <button type="button" className={styles.tuneInfo} onClick={() => { onClose(); onInspect(t); }}>
                        <span className={styles.tuneName}>
                          {t.brandName} {t.modelName}{gen && gen !== "Base" ? ` (${gen})` : ""}
                        </span>
                        <span className={styles.tuneMeta}>
                          {t.ecuName} · SW {t.swRaw} · {tuneLabel(t)}
                        </span>
                      </button>
                      <div className={styles.tuneRight}>
                        <strong>{price}</strong>
                        <button
                          type="button"
                          className="fv-primary"
                          style={{ minHeight: 28, paddingInline: 9, fontSize: 11.5 }}
                          onClick={() => { onClose(); onBuy(t); }}
                          aria-label={`Купить ${t.brandName} ${t.modelName}`}
                        >
                          <ShoppingCart size={12} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <p className={styles.footnote}>
              Отзывы файлов калибровщика читайте в паспорте каждой прошивки.
            </p>
          </div>
        )}
      </div>
    </dialog>
  );
}
