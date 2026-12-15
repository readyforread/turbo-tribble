"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, MessageSquare, Send, Star, ThumbsUp } from "lucide-react";
import {
  formatDateTimeRu,
  initials,
  type CommentDTO,
  type CommentSummary,
} from "@/lib/format";
import { hapticImpact, hapticNotify } from "@/lib/twa";
import styles from "./CommentsSection.module.css";

interface CommentsSectionProps {
  tuneId: number;
  title?: string;
  onToast: (msg: string, tone?: "ok" | "error") => void;
}

const EMPTY_SUMMARY: CommentSummary = {
  count: 0, avg: 0, five: 0, four: 0, three: 0, two: 0, one: 0,
};

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className={styles.stars} aria-label={`Оценка ${value} из 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          strokeWidth={1.6}
          fill={n <= Math.round(value) ? "currentColor" : "none"}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export function CommentsSection({ tuneId, title, onToast }: CommentsSectionProps) {
  const [items, setItems] = useState<CommentDTO[]>([]);
  const [summary, setSummary] = useState<CommentSummary>(EMPTY_SUMMARY);
  const [canReview, setCanReview] = useState(false);
  const [alreadyReviewed, setAlreadyReviewed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<"new" | "helpful">("new");
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [helped, setHelped] = useState<number[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("fv:helped_reviews");
      return raw ? ((JSON.parse(raw) as number[]) ?? []) : [];
    } catch {
      return [];
    }
  });
  const [error, setError] = useState("");

  const target = `tuneId=${tuneId}`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/comments?${target}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setItems(data.comments ?? []);
      setSummary(data.summary ?? EMPTY_SUMMARY);
      setCanReview(Boolean(data.canReview));
      setAlreadyReviewed(Boolean(data.alreadyReviewed));
    } catch {
      setError("Не удалось загрузить отзывы");
    } finally {
      setLoading(false);
    }
  }, [target]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await load();
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function submit() {
    if (text.trim().length < 12) {
      setError("Опишите опыт подробнее — минимум 12 символов.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tuneId, rating, body: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось отправить отзыв");
      setText("");
      setAlreadyReviewed(true);
      hapticNotify("success");
      onToast("Спасибо! Отзыв опубликован");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка отправки");
      hapticNotify("error");
    } finally {
      setSending(false);
    }
  }

  async function markHelpful(id: number) {
    if (helped.includes(id)) return;
    hapticImpact("light");
    setHelped((prev) => {
      const next = [...prev, id];
      try {
        localStorage.setItem("fv:helped_reviews", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    setItems((prev) => prev.map((c) => (c.id === id ? { ...c, helpfulCount: c.helpfulCount + 1 } : c)));
    await fetch(`/api/comments/${id}/helpful`, { method: "POST" }).catch(() => {});
  }

  const sorted = [...items].sort((a, b) =>
    sort === "helpful"
      ? b.helpfulCount - a.helpfulCount
      : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const maxBucket = Math.max(1, summary.five, summary.four, summary.three, summary.two, summary.one);

  return (
    <section className={styles.section} aria-label={title ?? "Отзывы"}>
      <div className={styles.head}>
        <h3 className={styles.heading}>
          <MessageSquare size={14} aria-hidden="true" />
          {title ?? "Отзывы мастеров"}
          {summary.count > 0 && <span className={styles.count}>{summary.count}</span>}
        </h3>
        {summary.count > 1 && (
          <div className={styles.sortToggle} role="group" aria-label="Сортировка отзывов">
            <button type="button" aria-pressed={sort === "new"} onClick={() => setSort("new")}>Новые</button>
            <button type="button" aria-pressed={sort === "helpful"} onClick={() => setSort("helpful")}>Полезные</button>
          </div>
        )}
      </div>

      {summary.count > 0 && (
        <div className={styles.summary}>
          <div className={styles.avgBox}>
            <strong>{summary.avg.toFixed(1)}</strong>
            <Stars value={summary.avg} size={13} />
            <span>{summary.count} отзыв{summary.count === 1 ? "" : summary.count < 5 ? "а" : "ов"}</span>
          </div>
          <div className={styles.bars}>
            {([5, 4, 3, 2, 1] as const).map((star) => {
              const value =
                star === 5 ? summary.five : star === 4 ? summary.four : star === 3 ? summary.three : star === 2 ? summary.two : summary.one;
              return (
                <div key={star} className={styles.barRow}>
                  <span>{star}</span>
                  <div className={styles.bar}><i style={{ width: `${Math.round((value / maxBucket) * 100)}%` }} /></div>
                  <em>{value}</em>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <div className={styles.loading}><Loader2 size={16} className="animate-spin" /></div>
      ) : sorted.length === 0 ? (
        <p className={styles.empty}>Пока нет отзывов. Если вы брали этот файл — расскажите, как всё прошло.</p>
      ) : (
        <ul className={styles.list}>
          {sorted.map((c) => (
            <li key={c.id} className={styles.item}>
              <span className={styles.avatar} aria-hidden="true">{initials(c.authorName)}</span>
              <div className={styles.itemBody}>
                <div className={styles.itemTop}>
                  <strong>{c.authorName}</strong>
                  {c.isVerifiedPurchase && (
                    <span className={styles.verified}><CheckCircle2 size={12} /> Покупка подтверждена</span>
                  )}
                  {c.isOwn && <span className={styles.own}>ваш отзыв</span>}
                  <span className={styles.date}>{formatDateTimeRu(c.createdAt)}</span>
                </div>
                <Stars value={c.rating} />
                <p>{c.body}</p>
                <button
                  type="button"
                  className={styles.helpful}
                  data-done={helped.includes(c.id) || undefined}
                  onClick={() => void markHelpful(c.id)}
                  disabled={helped.includes(c.id)}
                >
                  <ThumbsUp size={12} /> Полезно{c.helpfulCount > 0 ? ` · ${c.helpfulCount}` : ""}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {error && <p className="fv-error" role="alert">{error}</p>}

      {alreadyReviewed ? (
        <p className={styles.note}>Вы уже оставили отзыв. Спасибо!</p>
      ) : canReview ? (
        <div className={styles.form}>
          <div className={styles.formHead}>
            <span>Оставить отзыв</span>
            <div className={styles.ratingInput} role="radiogroup" aria-label="Ваша оценка">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} из 5`}
                  onClick={() => { setRating(n); hapticImpact("light"); }}
                >
                  <Star size={18} fill={n <= rating ? "currentColor" : "none"} />
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={3}
            maxLength={1200}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Как файл встал, что с ошибками, как клиент отреагировал…"
          />
          <div className={styles.formFoot}>
            <span>{text.length}/1200</span>
            <button type="button" className="fv-primary" style={{ minHeight: 34, fontSize: 12.5 }} disabled={sending} onClick={() => void submit()}>
              {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              Опубликовать
            </button>
          </div>
        </div>
      ) : (
        <p className={styles.note}>
          Отзыв можно оставить после покупки этого файла.
        </p>
      )}
    </section>
  );
}
